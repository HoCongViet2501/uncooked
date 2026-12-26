import { PLANNER } from "@repo/config";
import { describe, expect, it } from "vitest";
import { windowAlerts } from "./alerts";
import type { ExitState } from "./exit";
import { dayToPlan } from "./planner";
import { makeDay, makeTask } from "./testing";
import { addHours, addMinutes } from "./time";
import type { Instant, Session } from "./types";
import { dutyDays, lateStart, watchContract } from "./watchdog";

// Window d1 is 20:00–21:00 local on every day of makeDay.
for (const tz of ["Asia/Ho_Chi_Minh", "America/New_York"]) {
  const day = (date: string, plannedAt: Instant | null = "2026-12-01T00:00:00.000Z") => ({
    ...makeDay(date, tz),
    plannedAt,
  });
  /** Settled on time, as every day is while the system runs. */
  const past = (date: string, plannedAt?: null) => {
    const d = day(date, plannedAt);
    return { ...d, settledAt: d.endsAt };
  };
  const [mon, tue, wed, thu] = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"] as const;
  const start = (date: string) => day(date).windows[0]?.startsAt ?? "";
  const state = (over: Partial<ExitState["contract"]> = {}): ExitState => ({
    contract: {
      status: "active",
      signedAt: "2026-11-20T00:00:00.000Z",
      lastWarningSentAt: null,
      ...over,
    },
    discipline: [],
  });
  const week = [past(mon), past(tue), past(wed), day(thu)];

  describe(`watchdog in ${tz}`, () => {
    it("JOB-03, HB-01: a gap that still runs, in a day with a plan only", () => {
      const last = addMinutes(start(mon), 10);
      const now = addMinutes(start(mon), 30);
      const run = (plannedAt?: null) =>
        watchContract(state(), { lastHeartbeatAt: last, days: [day(mon, plannedAt)] }, now);
      expect(run().events).toEqual([
        { type: "VIOLATION", kind: "heartbeat_gap", key: last, gapStartedAt: last },
      ]);
      expect(run(null).events).toEqual([]);
    });

    it("JOB-03, HB-02: 72 hours and two missed windows", () => {
      const last = addHours(start(mon), -1);
      const now = addHours(last, 72);
      const out = watchContract(state(), { lastHeartbeatAt: last, days: week }, now);
      expect(out.state).toEqual({
        contract: { ...state().contract, status: "abandoned", lastWarningSentAt: now },
        discipline: [{ kind: "abandoned", at: now }],
      });
      expect(out.events.map((e) => e.type)).toEqual([
        "VIOLATION",
        "CONTRACT_ABANDONED",
        "LAST_WARNING",
      ]);
    });

    it("JOB-03, HB-02: no heartbeat ever counts from the signing, and is no gap", () => {
      const signedAt = addHours(start(mon), -1);
      const input = { lastHeartbeatAt: null, days: week };
      const out = watchContract(state({ signedAt }), input, addHours(signedAt, 72));
      expect(out.events.map((e) => e.type)).toEqual(["CONTRACT_ABANDONED", "LAST_WARNING"]);
    });

    it("JOB-03: windows without a plan are not missed", () => {
      const last = addHours(start(mon), -1);
      const days = [past(mon), past(tue, null), past(wed, null), day(thu)];
      const out = watchContract(state(), { lastHeartbeatAt: last, days }, addHours(last, 72));
      expect(out.state).toEqual(state());
    });

    it("JOB-03: nobody is given up while the system still settles the days it missed", () => {
      const last = addHours(start(mon), -1);
      const days = [past(mon), past(tue)];
      const now = addHours(last, 80);
      expect(watchContract(state(), { lastHeartbeatAt: last, days }, now).state).toEqual(state());
    });

    it("JOB-03: a day that the system settled hours late counts for nobody", () => {
      const last = addHours(start(mon), -1);
      const settled = (date: string, late: number) => {
        const d = day(date);
        return { ...d, settledAt: addHours(d.endsAt, late) };
      };
      const run = (late: number) => {
        const days = [settled(mon, late), settled(tue, 0), past(wed, null), day(thu)];
        return watchContract(state(), { lastHeartbeatAt: last, days }, addHours(last, 72));
      };
      expect(run(PLANNER.LATE_SETTLE_H).state.contract.status).toBe("abandoned");
      expect(run(PLANNER.LATE_SETTLE_H + 1)).toEqual({
        state: state(),
        events: [expect.objectContaining({ kind: "heartbeat_gap" })],
      });
      // The first day of an outage is as late while it still waits for its settlement.
      const open = [day(mon)];
      const end = day(mon).endsAt;
      expect(dutyDays(open, addHours(end, PLANNER.LATE_SETTLE_H))).toHaveLength(1);
      expect(dutyDays(open, addHours(end, PLANNER.LATE_SETTLE_H + 1))).toEqual([]);
    });

    it("JOB-03, JOB-05, PLAN-12: a window that a late plan dropped is no duty", () => {
      const at = (min: number) => addMinutes(start(mon), min);
      // Planned 20 minutes into the first window; a second one follows at 22:00.
      const base = day(mon);
      const [first] = base.windows;
      if (first === undefined) throw new Error("no window");
      const second = { ...first, id: "d2", startsAt: at(120), endsAt: at(180) };
      const late = dayToPlan({ ...base, windows: [first, second], quota: 4 }, at(20));
      expect(late.windows.map((w) => w.tasks)).toEqual([0, 2]);
      const task = makeTask({ id: "t", date: mon });
      const alert = { today: late, tasks: [task], sessions: [] };
      expect(windowAlerts(alert, at(16))).toEqual([]);
      expect(lateStart(alert, at(32))).toBeNull();
      expect(lateStart(alert, at(151))).toEqual({ date: mon, windowId: "d2" });
      const silent = { lastHeartbeatAt: at(-10), days: [late] };
      expect(watchContract(state(), silent, at(59)).events).toEqual([]);
      expect(watchContract(state(), silent, at(140)).events).toHaveLength(1);
      // With the dropped one there would be two missed windows.
      const days = [
        { ...late, settledAt: late.endsAt },
        past(tue, null),
        past(wed, null),
        day(thu),
      ];
      const out = watchContract(state(), { ...silent, days }, addHours(at(-10), 72));
      expect(out.state).toEqual(state());
    });

    it("JOB-03: the day of today may still wait for its plan", () => {
      const last = addHours(start(mon), -1);
      const days = [past(mon), past(tue), past(wed), day(thu, null)];
      const out = watchContract(state(), { lastHeartbeatAt: last, days }, addHours(last, 72));
      expect(out.state.contract.status).toBe("abandoned");
    });

    it("JOB-07: nothing for a contract that is over", () => {
      const last = addHours(start(mon), -1);
      const over = state({ status: "terminated" });
      const input = { lastHeartbeatAt: last, days: week };
      expect(watchContract(over, input, addHours(last, 72))).toEqual({ state: over, events: [] });
    });

    it("JOB-05, SESS-03: a late start, for as long as the window lasts", () => {
      const task = makeTask({ id: "t", date: mon });
      const at = (min: number) => addMinutes(start(mon), min);
      const late = (min: number, over: { sessions?: Session[]; planned?: null } = {}) =>
        lateStart(
          { today: day(mon, over.planned), tasks: [task], sessions: over.sessions ?? [] },
          at(min),
        );
      expect(late(29)).toBeNull();
      expect(late(30)).toEqual({ date: mon, windowId: "d1" });
      expect(late(59)).toEqual({ date: mon, windowId: "d1" });
      expect(late(60)).toBeNull();
      expect(late(30, { planned: null })).toBeNull();
      const session: Session = {
        id: "s",
        taskId: "t",
        startedAt: at(20),
        endedAt: at(25),
        violationCount: 0,
        overtimeAt: null,
      };
      expect(late(45, { sessions: [session] })).toBeNull();
      expect(late(45, { sessions: [{ ...session, startedAt: at(31), endedAt: null }] })).toEqual({
        date: mon,
        windowId: "d1",
      });
    });
  });
}
