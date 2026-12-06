// Regression tests for the M2b review findings.
import { describe, expect, it } from "vitest";
import { windowAlerts } from "./alerts";
import { requestAppeal, resolveAppeal } from "./appeal";
import { cancelChange, requestChange } from "./contract";
import { requestSickDay } from "./rest";
import { combineVerifierResults, startTask } from "./session";
import { canSettle, settleDay } from "./settle";
import { BASE_TERMS, DAILY_SCHEDULE, daysIn, makeDay, makeSettleState, makeTask } from "./testing";
import { addHours, addMinutes } from "./time";
import { requestTimezoneChange } from "./timezone";
import type { Appeal, ContractTerms, ScheduleWindow, Session, Task } from "./types";

const VN = "Asia/Ho_Chi_Minh";
const D = makeDay("2026-12-07", VN);
const NEXT = makeDay("2026-12-08", VN);
const T = D.endsAt;
const openOn = (task: Task, startedAt: string): Session => ({
  taskId: task.id ?? "",
  startedAt,
  endedAt: null,
  violationCount: 0,
  overtimeAt: null,
});
const lateStart = {
  type: "VIOLATION",
  kind: "late_start",
  key: "2026-12-08:d2",
  date: "2026-12-08",
  windowId: "d2",
};
const NEXT_2035 = "2026-12-08T13:35:00.000Z";

describe("stale sessions do not silence later windows", () => {
  it("REST-05: a sick day closes the session of a cancelled task", () => {
    const task = makeTask({ status: "active" });
    const session = openOn(task, "2026-12-07T08:00:00.000Z");
    const r = requestSickDay(
      { restDays: [], today: D, tasks: [task], discipline: [], sessions: [session] },
      "2026-12-07T08:30:00.000Z",
    );
    if (!r.ok) throw new Error(r.code);
    expect(r.value.state.sessions[0]?.endedAt).toBe("2026-12-07T08:30:00.000Z");
    const tomorrow = makeTask({ date: "2026-12-08" });
    expect(
      windowAlerts(
        {
          today: NEXT,
          tasks: [...r.value.state.tasks, tomorrow],
          sessions: r.value.state.sessions,
        },
        NEXT_2035,
      ),
    ).toEqual([lateStart]);
  });

  it("BANK-01: bankruptcy closes the sessions of cancelled debt tasks at T", () => {
    const debts = Array.from({ length: 6 }, () =>
      makeTask({ isDebt: true, debtSince: "2026-12-05", status: "active" }),
    );
    const first = debts[0] as Task;
    const r = settleDay(
      {
        ...makeSettleState(D, debts, { sessions: [openOn(first, "2026-12-07T16:30:00.000Z")] }),
        unlocks: [],
        appeals: [],
      },
      T,
    );
    expect(r.ok && r.value.state.sessions[0]?.endedAt).toBe(T);
  });

  it("APL-01: a won appeal closes the open session of the passed task", () => {
    const fail = {
      attemptNo: 1,
      submittedAt: "2026-12-07T13:30:00.000Z",
      verdict: "fail" as const,
      verdictAt: "2026-12-07T13:35:00.000Z",
      verifier: "ai_text",
    };
    const task = makeTask({ status: "active", attempts: 1, submissions: [fail] });
    const ctx = { days: daysIn(VN) };
    const asked = requestAppeal(
      { tasks: [task], ledger: [], appeals: [], sessions: [] },
      task.id ?? "",
      ctx,
      "2026-12-07T13:36:00.000Z",
    );
    if (!asked.ok) throw new Error(asked.code);
    const withSession = {
      ...asked.value.state,
      sessions: [openOn(task, "2026-12-07T13:40:00.000Z")],
    };
    const won = resolveAppeal(
      withSession,
      { taskId: task.id ?? "", attemptNo: 1, won: true, resolvedAt: "2026-12-07T13:50:00.000Z" },
      ctx,
    );
    expect(won.state.sessions[0]?.endedAt).toBe("2026-12-07T13:50:00.000Z");
  });

  it("SESS-03: an unended session whose task is no longer active does not count as started", () => {
    const cancelled = makeTask({ status: "cancelled", cancelReason: "sick" });
    const tomorrow = makeTask({ date: "2026-12-08" });
    const sessions = [openOn(cancelled, "2026-12-07T08:00:00.000Z")];
    expect(
      windowAlerts({ today: NEXT, tasks: [cancelled, tomorrow], sessions }, NEXT_2035),
    ).toEqual([lateStart]);
  });

  it("SESS-03: startTask closes a stale session without making it cover the current window", () => {
    const cancelled = makeTask({ status: "cancelled", cancelReason: "sick" });
    const tomorrow = makeTask({ date: "2026-12-08" });
    const sessions = [openOn(cancelled, "2026-12-07T08:00:00.000Z")];
    const started = startTask(
      { tasks: [cancelled, tomorrow], sessions, appeals: [] },
      tomorrow.id ?? "",
      NEXT_2035,
    );
    if (!started.ok) throw new Error(started.code);
    expect(started.value.state.sessions[0]?.endedAt).toBe("2026-12-07T08:00:00.000Z");
    expect(windowAlerts({ today: NEXT, ...started.value.state }, addMinutes(NEXT_2035, 1))).toEqual(
      [lateStart],
    );
  });
});

describe("cancelling a change keeps the schedule valid", () => {
  it("CHG-04: cancelling a relax that a later change relied on is rejected", () => {
    const a: ScheduleWindow = { id: "a", weekday: 1, start: "20:00", end: "22:00" };
    const c: ScheduleWindow = { id: "c", weekday: 1, start: "08:00", end: "09:00" };
    const others = DAILY_SCHEDULE.filter((w) => w.weekday !== 1);
    const base: ContractTerms = { ...BASE_TERMS, schedule: [...others, a, c] };
    const input = { base, changes: [], protectedBlocks: [], tz: VN };
    const MON_15 = "2026-12-07T08:00:00.000Z";
    const removeA = requestChange(input, { ...base, schedule: [...others, c] }, MON_15);
    if (!removeA.ok) throw new Error(removeA.code);
    const changes = removeA.value.state.map((x, i) => ({ ...x, id: `c${i}` }));
    const moveC = requestChange(
      { ...input, changes },
      { ...base, schedule: [...others, { ...c, start: "20:00", end: "22:00" }] },
      addHours(MON_15, 24),
    );
    if (!moveC.ok) throw new Error(moveC.code);
    expect(
      cancelChange(
        { base, changes: moveC.value.state, protectedBlocks: [] },
        "c0",
        addHours(MON_15, 25),
      ),
    ).toEqual({
      ok: false,
      code: "WINDOWS_OVERLAP",
    });
  });
});

describe("requests must belong to the current day", () => {
  it("REST-05: a sick day for a day that has already ended is rejected", () => {
    expect(
      requestSickDay(
        { restDays: [], today: D, tasks: [makeTask()], discipline: [], sessions: [] },
        addMinutes(T, 5),
      ),
    ).toEqual({ ok: false, code: "NOT_TODAY" });
  });

  it("TZ-01: a timezone change against a day that has already ended is rejected", () => {
    expect(
      requestTimezoneChange({ baseTz: VN, changes: [], today: D }, "Asia/Tokyo", addMinutes(T, 5)),
    ).toEqual({
      ok: false,
      code: "NOT_TODAY",
    });
  });
});

describe("appeal boundaries", () => {
  it("APL-05: settlement does not wait for an unresolved appeal from an earlier day", () => {
    const old: Appeal = {
      taskId: "x",
      attemptNo: 1,
      requestedAt: "2026-12-05T13:00:00.000Z",
      result: null,
      resolvedAt: null,
    };
    expect(canSettle({ ...makeSettleState(D, []), unlocks: [], appeals: [old] }, T)).toBe(true);
  });

  it("APL-05: a result at exactly T + 15 minutes still counts, like verdicts (SETTLE-07)", () => {
    const fail = {
      attemptNo: 1,
      submittedAt: "2026-12-07T16:50:00.000Z",
      verdict: "fail" as const,
      verdictAt: "2026-12-07T16:55:00.000Z",
      verifier: "ai_text",
    };
    const task = makeTask({ status: "active", attempts: 1, submissions: [fail] });
    const ctx = { days: daysIn(VN) };
    const asked = requestAppeal(
      { tasks: [task], ledger: [], appeals: [], sessions: [] },
      task.id ?? "",
      ctx,
      "2026-12-07T16:58:00.000Z",
    );
    if (!asked.ok) throw new Error(asked.code);
    const r = { taskId: task.id ?? "", attemptNo: 1, won: true };
    expect(
      resolveAppeal(asked.value.state, { ...r, resolvedAt: addMinutes(T, 15) }, ctx).events,
    ).toEqual([{ type: "APPEAL_RESOLVED", taskId: task.id, won: true }]);
  });
});

describe("verifier results", () => {
  it("ATT-04: an empty verifier list is a programming error", () => {
    expect(() => combineVerifierResults([])).toThrow();
  });
});
