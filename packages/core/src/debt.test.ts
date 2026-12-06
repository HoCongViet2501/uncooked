import { describe, expect, it } from "vitest";
import { applyVerdict, checkStartOrder, ledgerBalance, openDebts } from "./debt";
import { countQuotaMet } from "./quota-met";
import { daysIn, makeDay, makeTask, passed, submitted } from "./testing";
import type { LedgerEntry, Task } from "./types";

const VN = "Asia/Ho_Chi_Minh";
const NY = "America/New_York";

function failedOnce(submittedAt: string, overrides: Partial<Task> = {}): Task {
  return makeTask({
    status: "submitted",
    attempts: 2,
    submissions: [
      { attemptNo: 1, submittedAt, verdict: "fail", verdictAt: submittedAt, verifier: null },
      { attemptNo: 2, submittedAt, verdict: null, verdictAt: null, verifier: null },
    ],
    ...overrides,
  });
}

function invariantHolds(tasks: Task[], ledger: LedgerEntry[]): boolean {
  return ledgerBalance(ledger) === openDebts(tasks).length;
}

describe("debt order", () => {
  it("DEBT-01: a regular task cannot start while debt is open", () => {
    const debt = makeTask({ isDebt: true, debtSince: "2026-12-05" });
    const regular = makeTask();
    expect(checkStartOrder(regular, [debt, regular])).toEqual({ ok: false, code: "DEBT_FIRST" });
    expect(checkStartOrder(debt, [debt, regular])).toEqual({ ok: true, value: true });
  });

  it("DEBT-02: the oldest debt goes first, ties broken by created_at", () => {
    const d1 = makeTask({
      isDebt: true,
      debtSince: "2026-12-04",
      createdAt: "2026-12-04T10:00:00.000Z",
    });
    const d2 = makeTask({
      isDebt: true,
      debtSince: "2026-12-05",
      createdAt: "2026-12-03T10:00:00.000Z",
    });
    expect(checkStartOrder(d2, [d2, d1])).toEqual({ ok: false, code: "OLDEST_DEBT_FIRST" });
    const early = makeTask({
      isDebt: true,
      debtSince: "2026-12-05",
      createdAt: "2026-12-05T01:00:00.000Z",
    });
    const late = makeTask({
      isDebt: true,
      debtSince: "2026-12-05",
      createdAt: "2026-12-05T02:00:00.000Z",
    });
    expect(checkStartOrder(late, [late, early])).toEqual({ ok: false, code: "OLDEST_DEBT_FIRST" });
    expect(checkStartOrder(early, [late, early]).ok).toBe(true);
  });
});

describe("applyVerdict", () => {
  it("DEBT-03: a passed debt task pays one debt", () => {
    const debt = submitted("2026-12-08T10:00:00.000Z", { isDebt: true, debtSince: "2026-12-07" });
    const out = applyVerdict(
      { tasks: [debt], ledger: [] },
      {
        taskId: debt.id ?? "",
        attemptNo: 1,
        verdict: "pass",
        verdictAt: "2026-12-08T10:05:00.000Z",
      },
      { days: daysIn(VN) },
    );
    expect(out.state.tasks[0]).toMatchObject({
      status: "passed",
      passedAt: "2026-12-08T10:05:00.000Z",
    });
    expect(out.state.ledger).toEqual([
      { taskId: debt.id, delta: -1, reason: "paid", at: "2026-12-08T10:05:00.000Z" },
    ]);
    expect(out.events).toEqual([{ type: "DEBT_PAID", taskId: debt.id }]);
  });

  it("DEBT-04: a regular task failing its second attempt becomes a debt variant (Vietnam)", () => {
    // 2026-12-07T17:30Z is 00:30 on 2026-12-08 in Vietnam.
    const task = failedOnce("2026-12-07T17:00:00.000Z", { date: "2026-12-08" });
    const out = applyVerdict(
      { tasks: [task], ledger: [] },
      {
        taskId: task.id ?? "",
        attemptNo: 2,
        verdict: "fail",
        verdictAt: "2026-12-07T17:30:00.000Z",
      },
      { days: daysIn(VN) },
    );
    expect(out.state.tasks[0]?.status).toBe("failed");
    const variant = out.state.tasks[1];
    expect(variant).toMatchObject({
      status: "scheduled",
      isDebt: true,
      debtSince: "2026-12-08",
      date: "2026-12-08",
      originTaskId: task.id,
      attempts: 0,
    });
    expect(variant?.id).toBeUndefined();
    expect(out.state.ledger).toEqual([
      { taskId: task.id, delta: 1, reason: "failed", at: "2026-12-07T17:30:00.000Z" },
    ]);
    expect(out.events).toEqual([
      { type: "TASK_VARIANT_REQUESTED", originTaskId: task.id, debtSince: "2026-12-08" },
    ]);
  });

  it("DEBT-04: debt_since follows the New York calendar day", () => {
    const task = failedOnce("2026-12-07T17:00:00.000Z");
    const out = applyVerdict(
      { tasks: [task], ledger: [] },
      {
        taskId: task.id ?? "",
        attemptNo: 2,
        verdict: "fail",
        verdictAt: "2026-12-07T17:30:00.000Z",
      },
      { days: daysIn(NY) },
    );
    expect(out.state.tasks[1]?.debtSince).toBe("2026-12-07");
  });

  it("DEBT-05: a debt task failing its second attempt is replaced, debt count unchanged", () => {
    const debt = failedOnce("2026-12-08T10:00:00.000Z", { isDebt: true, debtSince: "2026-12-05" });
    const ledger: LedgerEntry[] = [
      { taskId: debt.id ?? null, delta: 1, reason: "unfinished", at: "2026-12-05T17:00:00.000Z" },
    ];
    const out = applyVerdict(
      { tasks: [debt], ledger },
      {
        taskId: debt.id ?? "",
        attemptNo: 2,
        verdict: "fail",
        verdictAt: "2026-12-08T10:05:00.000Z",
      },
      { days: daysIn(VN) },
    );
    expect(out.state.tasks[1]).toMatchObject({
      isDebt: true,
      debtSince: "2026-12-05",
      originTaskId: debt.id,
    });
    expect(out.state.ledger).toEqual(ledger);
    expect(openDebts(out.state.tasks)).toHaveLength(1);
    expect(invariantHolds(out.state.tasks, out.state.ledger)).toBe(true);
  });

  it("a failed first attempt returns the task to active", () => {
    const task = submitted("2026-12-08T10:00:00.000Z", { date: "2026-12-08" });
    const out = applyVerdict(
      { tasks: [task], ledger: [] },
      {
        taskId: task.id ?? "",
        attemptNo: 1,
        verdict: "fail",
        verdictAt: "2026-12-08T10:05:00.000Z",
      },
      { days: daysIn(VN) },
    );
    expect(out.state.tasks).toHaveLength(1);
    expect(out.state.tasks[0]).toMatchObject({ status: "active" });
    expect(out.state.tasks[0]?.submissions[0]).toMatchObject({
      verdict: "fail",
      verdictAt: "2026-12-08T10:05:00.000Z",
    });
    expect(out.events).toEqual([]);
  });

  it("the same verdict applied twice is a no-op the second time", () => {
    const debt = submitted("2026-12-08T10:00:00.000Z", { isDebt: true, debtSince: "2026-12-07" });
    const verdict = {
      taskId: debt.id ?? "",
      attemptNo: 1,
      verdict: "pass" as const,
      verdictAt: "2026-12-08T10:05:00.000Z",
    };
    const once = applyVerdict({ tasks: [debt], ledger: [] }, verdict, { days: daysIn(VN) });
    const twice = applyVerdict(once.state, verdict, { days: daysIn(VN) });
    expect(twice).toEqual({ state: once.state, events: [] });
  });
});

describe("debt and quota", () => {
  const day = makeDay("2026-12-08", VN);

  it("DEBT-06: paying a debt today does not count toward today's quota", () => {
    const debtPaid = passed("2026-12-08T10:00:00.000Z", "2026-12-08T10:05:00.000Z", {
      date: "2026-12-07",
      isDebt: true,
      debtSince: "2026-12-07",
    });
    const regular = passed("2026-12-08T11:00:00.000Z", "2026-12-08T11:05:00.000Z", {
      date: "2026-12-08",
    });
    expect(countQuotaMet(day, [debtPaid, regular], day.endsAt, day.endsAt)).toBe(1);
  });

  it("DEBT-07: a task of D paid on D+1 counts for neither day", () => {
    const prev = makeDay("2026-12-07", VN);
    const paidNextDay = passed("2026-12-08T02:00:00.000Z", "2026-12-08T02:05:00.000Z", {
      date: "2026-12-07",
      isDebt: true,
      debtSince: "2026-12-07",
    });
    expect(countQuotaMet(prev, [paidNextDay], prev.endsAt, prev.endsAt)).toBe(0);
    expect(countQuotaMet(day, [paidNextDay], day.endsAt, day.endsAt)).toBe(0);
  });

  it("DEBT-08: ledger balance equals open debts through fail, variant, pay", () => {
    const regular = failedOnce("2026-12-08T10:00:00.000Z");
    let state = { tasks: [regular], ledger: [] as LedgerEntry[] };
    expect(invariantHolds(state.tasks, state.ledger)).toBe(true);
    state = applyVerdict(
      state,
      {
        taskId: regular.id ?? "",
        attemptNo: 2,
        verdict: "fail",
        verdictAt: "2026-12-08T10:05:00.000Z",
      },
      { days: daysIn(VN) },
    ).state;
    expect(invariantHolds(state.tasks, state.ledger)).toBe(true);
    // The API inserts the variant and gives it an id; the user submits it.
    const variant = {
      ...(state.tasks[1] as Task),
      id: "variant-1",
      status: "submitted" as const,
      attempts: 1,
      submissions: [
        {
          attemptNo: 1,
          submittedAt: "2026-12-08T12:00:00.000Z",
          verdict: null,
          verdictAt: null,
          verifier: null,
        },
      ],
    };
    state = { ...state, tasks: [state.tasks[0] as Task, variant] };
    state = applyVerdict(
      state,
      { taskId: "variant-1", attemptNo: 1, verdict: "pass", verdictAt: "2026-12-08T12:05:00.000Z" },
      { days: daysIn(VN) },
    ).state;
    expect(openDebts(state.tasks)).toHaveLength(0);
    expect(invariantHolds(state.tasks, state.ledger)).toBe(true);
  });
});
