// Regression tests for the minor findings of the M2a review, plus ENF-20 and QUOTA-17 (rules-spec v3.2).
import { describe, expect, it } from "vitest";
import { dayFor } from "./days";
import { applyVerdict, openDebts } from "./debt";
import { blockPolicy, computeEnforcement, type EnforcementInput } from "./enforcement";
import { buildDaySnapshot, checkPlanMissing, completePlan, newDayPlan } from "./plan";
import { validateSchedule } from "./quota";
import { settleDay } from "./settle";
import { DAILY_SCHEDULE, makeDay, makeSettleState, makeTask, passed } from "./testing";
import { addMinutes, localMidnight, settlementInstant } from "./time";
import type { LedgerEntry, Task } from "./types";

const VN = "Asia/Ho_Chi_Minh";
const LONDON = "Europe/London";

describe("M2a review minors", () => {
  it("SETTLE-02: the unfinished ledger row is dated T(D), not the settlement run time", () => {
    const day = makeDay("2026-12-07", VN);
    const open = makeTask();
    const r = settleDay(
      { ...makeSettleState(day, [open]), unlocks: [], appeals: [] },
      addMinutes(day.endsAt, 20),
    );
    expect(r.ok && r.value.state.ledger).toEqual([
      { taskId: open.id, delta: 1, reason: "unfinished", at: day.endsAt },
    ]);
  });

  it("QUOTA-14: an ambiguous local midnight takes the earlier occurrence (Havana DST end)", () => {
    expect(localMidnight("2026-11-01", "America/Havana")).toBe("2026-11-01T04:00:00.000Z");
    expect(settlementInstant("2026-10-31", "America/Havana")).toBe("2026-11-01T04:00:00.000Z");
  });

  it("DEBT-04: debt_since inside a westward timezone gap is the next day's label", () => {
    const vnDay = makeDay("2026-12-07", VN);
    const londonDay = buildDaySnapshot({
      date: "2026-12-08",
      tz: LONDON,
      schedule: DAILY_SCHEDULE,
      tasksPerHour: 2,
      restDay: false,
    });
    const task = makeTask({
      date: "2026-12-08",
      status: "submitted",
      attempts: 2,
      submissions: [
        {
          attemptNo: 1,
          submittedAt: "2026-12-07T17:40:00.000Z",
          verdict: "fail",
          verdictAt: "2026-12-07T17:45:00.000Z",
          verifier: "ai_text",
        },
        {
          attemptNo: 2,
          submittedAt: "2026-12-07T17:50:00.000Z",
          verdict: null,
          verdictAt: null,
          verifier: null,
        },
      ],
    });
    const out = applyVerdict(
      { tasks: [task], ledger: [] as LedgerEntry[] },
      {
        taskId: task.id ?? "",
        attemptNo: 2,
        verdict: "fail",
        verdictAt: "2026-12-07T18:00:00.000Z",
      },
      { days: [vnDay, londonDay] },
    );
    expect(out.state.tasks[1]?.debtSince).toBe("2026-12-08");
    expect(out.state.ledger.map((e) => e.reason)).toEqual(["failed"]);
  });

  it("applyVerdict stores the deciding verifier on the submission", () => {
    const task = makeTask({
      status: "submitted",
      attempts: 1,
      submissions: [
        {
          attemptNo: 1,
          submittedAt: "2026-12-07T13:10:00.000Z",
          verdict: null,
          verdictAt: null,
          verifier: null,
        },
      ],
    });
    const out = applyVerdict(
      { tasks: [task], ledger: [] as LedgerEntry[] },
      {
        taskId: task.id ?? "",
        attemptNo: 1,
        verdict: "fail",
        verdictAt: "2026-12-07T13:20:00.000Z",
        verifier: "quiz",
      },
      { days: [makeDay("2026-12-07", VN)] },
    );
    expect(out.state.tasks[0]?.submissions[0]?.verifier).toBe("quiz");
  });

  it("DEBT-02: a debt without debt_since sorts after dated debts", () => {
    const undated: Task = makeTask({ isDebt: true, debtSince: null });
    const dated = makeTask({ isDebt: true, debtSince: "2026-12-05" });
    expect(openDebts([undated, dated]).map((t) => t.id)).toEqual([dated.id, undated.id]);
  });

  it("PLAN-01: completePlan rejects a day that does not follow the settled day", () => {
    const current = makeDay("2026-12-07", VN, { settledAt: "2026-12-07T17:00:00.000Z" });
    const next = newDayPlan(
      buildDaySnapshot({
        date: "2026-12-09",
        tz: VN,
        schedule: DAILY_SCHEDULE,
        tasksPerHour: 2,
        restDay: false,
      }),
      null,
    );
    expect(completePlan(next, current, "2026-12-07T17:20:00.000Z")).toEqual({
      ok: false,
      code: "WRONG_DAY",
    });
  });

  it("PLAN-01: the first day of a contract plans without a previous day", () => {
    const first = newDayPlan(
      buildDaySnapshot({
        date: "2026-12-08",
        tz: VN,
        schedule: DAILY_SCHEDULE,
        tasksPerHour: 2,
        restDay: false,
      }),
      "2026-12-07T08:00:00.000Z",
    );
    const r = completePlan(first, null, "2026-12-07T08:01:00.000Z");
    expect(r.ok && r.value.state.plannedAt).toBe("2026-12-07T08:01:00.000Z");
  });

  it("PLAN-04: PLAN_MISSING carries the date as its dedupe key", () => {
    const next = newDayPlan(
      buildDaySnapshot({
        date: "2026-12-08",
        tz: VN,
        schedule: DAILY_SCHEDULE,
        tasksPerHour: 2,
        restDay: false,
      }),
      null,
    );
    const first = next.windows[0]?.startsAt ?? "";
    expect(checkPlanMissing(next, first)).toEqual([
      { type: "PLAN_MISSING", date: "2026-12-08", key: "2026-12-08" },
    ]);
  });

  it("QUOTA-17: malformed times are rejected with INVALID_TIME", () => {
    const bad = (start: string, end: string) =>
      validateSchedule([{ id: "x", weekday: 1, start, end } as never], []);
    expect(bad("25:00", "26:00")).toEqual({ ok: false, code: "INVALID_TIME" });
    expect(bad("ab:cd", "21:00")).toEqual({ ok: false, code: "INVALID_TIME" });
    expect(bad("20:00", "20:75")).toEqual({ ok: false, code: "INVALID_TIME" });
    expect(bad("24:00", "24:00")).toEqual({ ok: false, code: "INVALID_TIME" });
    expect(bad("23:00", "24:00")).toEqual({ ok: true, value: true });
  });
});

describe("dayFor", () => {
  const vnDay = makeDay("2026-12-07", VN);
  const londonDay = buildDaySnapshot({
    date: "2026-12-08",
    tz: LONDON,
    schedule: DAILY_SCHEDULE,
    tasksPerHour: 2,
    restDay: false,
  });
  it("returns the snapshot containing the instant, the next one inside a gap, else null", () => {
    expect(dayFor("2026-12-07T10:00:00.000Z", [londonDay, vnDay])?.date).toBe("2026-12-07");
    expect(dayFor("2026-12-07T17:00:00.000Z", [vnDay, londonDay])?.date).toBe("2026-12-08");
    expect(dayFor("2026-12-08T00:00:00.000Z", [vnDay, londonDay])?.date).toBe("2026-12-08");
    expect(dayFor("2026-12-09T00:00:00.000Z", [vnDay, londonDay])).toBeNull();
  });
});

describe("ENF-20", () => {
  const today = makeDay("2026-12-07", VN);
  const inWindow = "2026-12-07T13:30:00.000Z";
  const debt = makeTask({ isDebt: true, debtSince: "2026-12-06" });
  const done = [
    passed("2026-12-07T13:05:00.000Z", "2026-12-07T13:06:00.000Z"),
    passed("2026-12-07T13:10:00.000Z", "2026-12-07T13:11:00.000Z"),
  ];
  const input = (tasks: Task[]): EnforcementInput => ({
    today,
    tasks,
    lockdowns: [],
    unlocks: [],
    budgetUsedMin: 0,
    budgetMin: 60,
    contractStatus: "active",
  });
  const ctx = { alwaysAllow: ["app.example"], sessionAllowed: [] };

  it("ENF-20: whitelist contract with debt inside a window gets WINDOW_LOCK and the whitelist", () => {
    const status = computeEnforcement(input([debt]), inWindow);
    expect(status).toBe("WINDOW_LOCK");
    const contract = {
      blockMode: "whitelist" as const,
      blacklist: ["youtube.com"],
      whitelist: ["leetcode.com"],
    };
    expect(blockPolicy(status, contract, ctx)).toEqual({
      kind: "whitelist",
      allow: ["app.example", "leetcode.com"],
    });
  });

  it("ENF-20: blacklist contract with debt inside a window blocks the blacklist", () => {
    const status = computeEnforcement(input([debt]), inWindow);
    const contract = { blockMode: "blacklist" as const, blacklist: ["youtube.com"], whitelist: [] };
    expect(blockPolicy(status, contract, ctx)).toEqual({
      kind: "blacklist",
      block: ["youtube.com"],
      allow: ["app.example"],
    });
  });

  it("ENF-20: never BUDGET while debt remains, even with quota met and budget left", () => {
    expect(computeEnforcement(input([debt, ...done]), inWindow)).toBe("WINDOW_LOCK");
    expect(computeEnforcement(input([debt, ...done]), "2026-12-07T10:00:00.000Z")).toBe(
      "DEBT_LOCK",
    );
  });
});
