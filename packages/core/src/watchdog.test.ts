import { describe, expect, it } from "vitest";
import type { ExitState } from "./exit";
import { makeDay, makeTask } from "./testing";
import { addHours, addMinutes } from "./time";
import type { Instant, Session } from "./types";
import { lateStart, watchContract } from "./watchdog";

// Window d1 is 20:00–21:00 local on every day of makeDay.
for (const tz of ["Asia/Ho_Chi_Minh", "America/New_York"]) {
  const day = (date: string, plannedAt: Instant | null = "2026-12-01T00:00:00.000Z") => ({
    ...makeDay(date, tz),
    plannedAt,
  });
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
  const week = [day(mon), day(tue), day(wed), day(thu)];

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
      const days = [day(mon), day(tue, null), day(wed, null), day(thu)];
      const out = watchContract(state(), { lastHeartbeatAt: last, days }, addHours(last, 72));
      expect(out.state).toEqual(state());
    });

    it("JOB-03: nobody is given up while the system still settles the days it missed", () => {
      const last = addHours(start(mon), -1);
      const days = [day(mon), day(tue)];
      const now = addHours(last, 80);
      expect(watchContract(state(), { lastHeartbeatAt: last, days }, now).state).toEqual(state());
    });

    it("JOB-03: the day of today may still wait for its plan", () => {
      const last = addHours(start(mon), -1);
      const days = [day(mon), day(tue), day(wed), day(thu, null)];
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
