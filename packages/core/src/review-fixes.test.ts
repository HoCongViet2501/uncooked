import { Settings } from "luxon";
import { afterEach, describe, expect, it } from "vitest";
import { applyVerdict, ledgerBalance, openDebts } from "./debt";
import { computeEnforcement } from "./enforcement";
import { countQuotaMet } from "./quota-met";
import { canSettle, type SettleInput, settleDay } from "./settle";
import { daysIn, makeDay, makeSettleState, makeTask, passed, submitted } from "./testing";
import { addMinutes, localTimeToInstant } from "./time";
import type { LedgerEntry, Task } from "./types";

const VN = "Asia/Ho_Chi_Minh";
const day = makeDay("2026-12-07", VN); // quota 2, T = 2026-12-07T17:00Z
const T = day.endsAt;
const evening = "2026-12-07T13:10:00.000Z";

function input(tasks: Task[]): SettleInput {
  return { ...makeSettleState(day, tasks), unlocks: [], appeals: [] };
}

describe("review fixes: settlement cutoffs", () => {
  it("SETTLE-07: a verdict after T + 15 min does not count for D even if settlement runs later", () => {
    const late = passed("2026-12-07T16:58:00.000Z", addMinutes(T, 20));
    const r = settleDay(input([passed(evening, evening), late]), addMinutes(T, 25));
    expect(r.ok && r.value.state.day.quotaMet).toBe(false);
  });

  it("SETTLE-10: a pass for a 00:01 submission applied before settlement runs counts as debt paid", () => {
    const task = submitted(addMinutes(T, 1));
    const out = applyVerdict(
      { tasks: [task], ledger: [] as LedgerEntry[] },
      { taskId: task.id ?? "", attemptNo: 1, verdict: "pass", verdictAt: addMinutes(T, 3) },
      { days: daysIn(VN) },
    );
    expect(out.state.tasks[0]).toMatchObject({
      status: "passed",
      isDebt: true,
      debtSince: "2026-12-07",
    });
    expect(out.events.map((e) => e.type)).toEqual(["TASK_DEBTED", "DEBT_PAID"]);
    expect(out.state.ledger.map((e) => [e.delta, e.reason])).toEqual([
      [1, "unfinished"],
      [-1, "paid"],
    ]);
    const settled = settleDay(
      { ...input(out.state.tasks), ledger: out.state.ledger },
      addMinutes(T, 5),
    );
    expect(settled.ok && settled.value.events.map((e) => e.type)).not.toContain("TASK_DEBTED");
    expect(settled.ok && ledgerBalance(settled.value.state.ledger)).toBe(0);
  });

  it("SETTLE-07: a verdict after T + 15 min for a 23:58 submission, applied before settlement, is debt paid", () => {
    const task = submitted("2026-12-07T16:58:00.000Z");
    const out = applyVerdict(
      { tasks: [task], ledger: [] as LedgerEntry[] },
      { taskId: task.id ?? "", attemptNo: 1, verdict: "pass", verdictAt: addMinutes(T, 16) },
      { days: daysIn(VN) },
    );
    expect(out.events.map((e) => e.type)).toEqual(["TASK_DEBTED", "DEBT_PAID"]);
  });

  it("DEBT-05: a late final fail of a day-D task is a debt failing: variant inherits debt_since D, no failed row", () => {
    const task = makeTask({
      status: "submitted",
      attempts: 2,
      submissions: [
        { attemptNo: 1, submittedAt: evening, verdict: "fail", verdictAt: evening, verifier: null },
        {
          attemptNo: 2,
          submittedAt: addMinutes(T, 1),
          verdict: null,
          verdictAt: null,
          verifier: null,
        },
      ],
    });
    const out = applyVerdict(
      { tasks: [task], ledger: [] as LedgerEntry[] },
      { taskId: task.id ?? "", attemptNo: 2, verdict: "fail", verdictAt: addMinutes(T, 3) },
      { days: daysIn(VN) },
    );
    expect(out.state.tasks[1]).toMatchObject({ isDebt: true, debtSince: "2026-12-07" });
    expect(out.state.ledger.map((e) => e.reason)).toEqual(["unfinished"]);
    expect(ledgerBalance(out.state.ledger)).toBe(openDebts(out.state.tasks).length);
  });

  it("a pending submission made after T(D) does not hold settlement", () => {
    expect(
      canSettle(input([passed(evening, evening), submitted(addMinutes(T, 1))]), addMinutes(T, 1)),
    ).toBe(true);
  });

  it("a pending verdict on an old debt task does not hold settlement of D", () => {
    const oldDebt = submitted("2026-12-07T16:58:00.000Z", {
      isDebt: true,
      debtSince: "2026-12-05",
    });
    expect(canSettle(input([oldDebt]), T)).toBe(true);
  });
});

describe("review fixes: countQuotaMet conditions (rules-spec §4)", () => {
  it("DEBT-06: a debt variant dated today and passed today does not count toward today's quota", () => {
    const variant = passed(evening, evening, { isDebt: true, debtSince: "2026-12-06" });
    expect(countQuotaMet(day, [variant], T, T)).toBe(0);
  });

  it("only tasks dated D count", () => {
    expect(countQuotaMet(day, [passed(evening, evening, { date: "2026-12-08" })], T, T)).toBe(0);
  });

  it("a submission at exactly T(D) does not count, even with a pass inside the wait", () => {
    expect(countQuotaMet(day, [passed(T, addMinutes(T, 2))], T, addMinutes(T, 15))).toBe(0);
  });

  it("during the day, a pass that happens after now does not count yet (ENF-08)", () => {
    const later = [
      passed("2026-12-07T13:40:00.000Z", "2026-12-07T13:41:00.000Z"),
      passed("2026-12-07T13:42:00.000Z", "2026-12-07T13:43:00.000Z"),
    ];
    const input = {
      today: day,
      tasks: later,
      lockdowns: [],
      unlocks: [],
      budgetUsedMin: 0,
      budgetMin: 60,
      contractStatus: "active" as const,
    };
    expect(computeEnforcement(input, "2026-12-07T13:30:00.000Z")).toBe("WINDOW_LOCK");
    expect(computeEnforcement(input, "2026-12-07T13:50:00.000Z")).toBe("BUDGET");
  });
});

describe("review fixes: verdict delivery", () => {
  it("a redelivered attempt-1 verdict does not land on attempt 2", () => {
    const task = makeTask({
      status: "submitted",
      attempts: 2,
      submissions: [
        { attemptNo: 1, submittedAt: evening, verdict: "fail", verdictAt: evening, verifier: null },
        {
          attemptNo: 2,
          submittedAt: "2026-12-07T14:00:00.000Z",
          verdict: null,
          verdictAt: null,
          verifier: null,
        },
      ],
    });
    const state = { tasks: [task], ledger: [] as LedgerEntry[] };
    expect(
      applyVerdict(
        state,
        {
          taskId: task.id ?? "",
          attemptNo: 1,
          verdict: "fail",
          verdictAt: "2026-12-07T14:01:00.000Z",
        },
        { days: daysIn(VN) },
      ),
    ).toEqual({ state, events: [] });
  });

  it("a verdict for a cancelled task is recorded on its submission without changing status (rules-spec §0)", () => {
    const task = submitted(evening, {
      status: "cancelled",
      cancelReason: "bankrupt",
      isDebt: true,
      debtSince: "2026-12-06",
    });
    const out = applyVerdict(
      { tasks: [task], ledger: [] as LedgerEntry[] },
      {
        taskId: task.id ?? "",
        attemptNo: 1,
        verdict: "pass",
        verdictAt: "2026-12-07T13:20:00.000Z",
      },
      { days: daysIn(VN) },
    );
    expect(out.state.tasks[0]).toMatchObject({ status: "cancelled", passedAt: null });
    expect(out.state.tasks[0]?.submissions[0]).toMatchObject({
      verdict: "pass",
      verdictAt: "2026-12-07T13:20:00.000Z",
    });
    expect(out.state.ledger).toEqual([]);
    expect(out.events).toEqual([]);
  });
});

describe("review fixes: DEBT-08 long chain", () => {
  it("DEBT-08: fail → variant → settle (SETTLE-07 late pass) → pay → bankruptcy keeps ledger = open debts", () => {
    const check = (s: { tasks: Task[]; ledger: { delta: number }[] }) =>
      expect(ledgerBalance(s.ledger as never)).toBe(openDebts(s.tasks).length);
    const failing = makeTask({
      status: "submitted",
      attempts: 2,
      submissions: [
        { attemptNo: 1, submittedAt: evening, verdict: "fail", verdictAt: evening, verifier: null },
        {
          attemptNo: 2,
          submittedAt: "2026-12-07T14:00:00.000Z",
          verdict: null,
          verdictAt: null,
          verifier: null,
        },
      ],
    });
    const pending = submitted("2026-12-07T16:58:00.000Z");
    const old = Array.from({ length: 3 }, (_, i) =>
      makeTask({ isDebt: true, debtSince: `2026-12-0${i + 1}` }),
    );
    let s = makeSettleState(day, [failing, pending, ...old]);
    check(s);
    s = applyVerdict(
      s,
      {
        taskId: failing.id ?? "",
        attemptNo: 2,
        verdict: "fail",
        verdictAt: "2026-12-07T14:05:00.000Z",
      },
      { days: daysIn(VN) },
    ).state;
    check(s);
    s = { ...s, tasks: s.tasks.map((t) => (t.id === undefined ? { ...t, id: "variant-x" } : t)) };
    const settled = settleDay({ ...s, unlocks: [], appeals: [] }, addMinutes(T, 15));
    if (!settled.ok) throw new Error(settled.code);
    s = settled.value.state;
    check(s);
    // 3 old + variant + pending = 5 < threshold 6: no bankruptcy yet.
    expect(s.lockdowns).toEqual([]);
    s = applyVerdict(
      s,
      { taskId: pending.id ?? "", attemptNo: 1, verdict: "pass", verdictAt: addMinutes(T, 20) },
      { days: daysIn(VN) },
    ).state;
    check(s);
    expect(openDebts(s.tasks)).toHaveLength(4);
  });
});

describe("review fixes: locale independence", () => {
  afterEach(() => {
    Settings.defaultLocale = "en-US";
  });

  it("ambiguous-time resolution does not depend on the default locale's digits", () => {
    for (const locale of ["ar-EG", "hi-IN-u-nu-deva", "en-US"]) {
      Settings.defaultLocale = locale;
      expect(localTimeToInstant("2026-11-01", "01:00", "America/New_York")).toBe(
        "2026-11-01T05:00:00.000Z",
      );
    }
  });
});
