import { describe, expect, it } from "vitest";
import { applyVerdict, ledgerBalance, openDebts } from "./debt";
import { canSettle, type SettleInput, settleDay } from "./settle";
import { daysIn, makeDay, makeSettleState, makeTask, passed, submitted } from "./testing";
import { addMillis, addMinutes } from "./time";
import type { DayPlanState, Task } from "./types";

const VN = "Asia/Ho_Chi_Minh";
const NY = "America/New_York";

function input(day: DayPlanState, tasks: Task[], extra: Partial<SettleInput> = {}): SettleInput {
  return { ...makeSettleState(day, tasks), unlocks: [], appeals: [], ...extra };
}

function settleOk(i: SettleInput, now: string) {
  const r = settleDay(i, now);
  if (!r.ok) throw new Error(`settleDay failed: ${r.code}`);
  return r.value;
}

const day = makeDay("2026-12-07", VN); // quota 2, quotaRef 2, T = 2026-12-07T17:00Z
const T = day.endsAt;
const evening = "2026-12-07T13:10:00.000Z"; // 20:10 in Vietnam

describe("settleDay", () => {
  it("SETTLE-01: quota 2 met, no debt → quota met, streak +1", () => {
    const tasks = [passed(evening, evening), passed(evening, evening)];
    const out = settleOk(input(day, tasks), T);
    expect(out.state.day).toMatchObject({ settledAt: T, quotaMet: true, streakAfter: 4 });
    expect(out.state.ledger).toEqual([]);
    expect(out.events.at(-1)).toEqual({
      type: "DAY_SETTLED",
      date: "2026-12-07",
      quotaMet: true,
      streakAfter: 4,
    });
  });

  it("SETTLE-02: one unfinished task becomes debt with debt_since = D", () => {
    const open = makeTask();
    const out = settleOk(input(day, [passed(evening, evening), open]), T);
    const debted = out.state.tasks.find((t) => t.id === open.id);
    expect(debted).toMatchObject({ isDebt: true, debtSince: "2026-12-07", status: "scheduled" });
    expect(out.state.ledger).toEqual([{ taskId: open.id, delta: 1, reason: "unfinished", at: T }]);
    expect(out.events).toContainEqual({
      type: "TASK_DEBTED",
      taskId: open.id,
      debtSince: "2026-12-07",
    });
    expect(out.state.day).toMatchObject({ quotaMet: false, streakAfter: 0 });
  });

  it("SETTLE-03: two active/scheduled tasks add two debts", () => {
    const out = settleOk(input(day, [makeTask({ status: "active" }), makeTask()]), T);
    expect(ledgerBalance(out.state.ledger)).toBe(2);
  });

  it("SETTLE-04: a task already failed (variant created) is not debted again", () => {
    const failed = makeTask({ status: "failed", attempts: 2 });
    const variant = makeTask({
      isDebt: true,
      debtSince: "2026-12-07",
      originTaskId: failed.id ?? null,
    });
    const out = settleOk(input(day, [failed, variant]), T);
    expect(out.state.ledger.filter((e) => e.at === T)).toEqual([]);
    expect(openDebts(out.state.tasks)).toHaveLength(1);
  });

  it("SETTLE-05: two old debts stay two", () => {
    const old = [
      makeTask({ isDebt: true, debtSince: "2026-12-05" }),
      makeTask({ isDebt: true, debtSince: "2026-12-06" }),
    ];
    const out = settleOk(
      input(day, [...old, passed(evening, evening), passed(evening, evening)]),
      T,
    );
    expect(openDebts(out.state.tasks)).toHaveLength(2);
    expect(ledgerBalance(out.state.ledger)).toBe(2);
  });

  it("SETTLE-06: settlement is not due 1 ms before T(D) (Vietnam and New York)", () => {
    expect(canSettle(input(day, []), addMillis(T, -1))).toBe(false);
    expect(canSettle(input(day, []), T)).toBe(true);
    expect(settleDay(input(day, []), addMillis(T, -1))).toEqual({ ok: false, code: "NOT_DUE" });
    const ny = makeDay("2026-11-01", NY); // 25-hour day
    expect(ny.endsAt).toBe("2026-11-02T05:00:00.000Z");
    expect(canSettle(input(ny, []), addMillis(ny.endsAt, -1))).toBe(false);
    expect(canSettle(input(ny, []), ny.endsAt)).toBe(true);
  });

  it("SETTLE-07: a verdict arriving within the 15-minute wait counts for D", () => {
    const late = passed("2026-12-07T16:58:00.000Z", addMinutes(T, 10)); // submitted 23:58, passed 00:10
    const out = settleOk(input(day, [passed(evening, evening), late]), addMinutes(T, 10));
    expect(out.state.day.quotaMet).toBe(true);
    expect(out.state.ledger).toEqual([]);
  });

  it("SETTLE-07: settlement waits for a pending verdict until exactly T + 15 min, then debts it", () => {
    const pending = submitted("2026-12-07T16:58:00.000Z");
    const i = input(day, [passed(evening, evening), pending]);
    expect(settleDay(i, addMillis(addMinutes(T, 15), -1))).toEqual({
      ok: false,
      code: "WAITING_FOR_VERDICT",
    });
    const out = settleOk(i, addMinutes(T, 15));
    expect(out.state.tasks.find((t) => t.id === pending.id)).toMatchObject({
      status: "submitted",
      isDebt: true,
      debtSince: "2026-12-07",
    });
    const paid = applyVerdict(
      out.state,
      { taskId: pending.id ?? "", attemptNo: 1, verdict: "pass", verdictAt: addMinutes(T, 20) },
      { days: daysIn(VN) },
    );
    expect(paid.events).toEqual([{ type: "DEBT_PAID", taskId: pending.id }]);
    expect(ledgerBalance(paid.state.ledger)).toBe(0);
  });

  it("SETTLE-08: a rest day without tasks keeps debt and the streak", () => {
    const rest = makeDay("2026-12-07", VN, { windows: [], quota: 0 });
    const old = makeTask({ isDebt: true, debtSince: "2026-12-05" });
    const noDebt = settleOk(input(rest, []), T);
    expect(noDebt.state.day).toMatchObject({ quotaMet: true, streakAfter: 3 });
    const withDebt = settleOk(input(rest, [old]), T);
    expect(openDebts(withDebt.state.tasks)).toHaveLength(1);
    expect(withDebt.state.day.streakAfter).toBe(0);
  });

  it("SETTLE-09: settling an already settled day changes nothing", () => {
    const i = input({ ...day, settledAt: T, quotaMet: false, streakAfter: 0 }, [makeTask()]);
    expect(settleDay(i, addMinutes(T, 30))).toEqual({ ok: true, value: { state: i, events: [] } });
  });

  it("SETTLE-10: a submission at 00:01 on D+1 does not count for D and later pays the debt", () => {
    const task = makeTask();
    const out = settleOk(input(day, [passed(evening, evening), task]), T);
    expect(out.state.day.quotaMet).toBe(false);
    const resubmitted = out.state.tasks.map((t) =>
      t.id === task.id
        ? {
            ...t,
            status: "submitted" as const,
            attempts: 1,
            submissions: [
              {
                attemptNo: 1,
                submittedAt: addMinutes(T, 1),
                verdict: null,
                verdictAt: null,
                verifier: null,
              },
            ],
          }
        : t,
    );
    const paid = applyVerdict(
      { ...out.state, tasks: resubmitted },
      { taskId: task.id ?? "", attemptNo: 1, verdict: "pass", verdictAt: addMinutes(T, 3) },
      { days: daysIn(VN) },
    );
    expect(paid.events).toEqual([{ type: "DEBT_PAID", taskId: task.id }]);
  });

  it("STREAK_CHANGED is emitted only when the streak changes", () => {
    const out = settleOk(input(day, [makeTask(), makeTask()]), T);
    expect(out.events).toContainEqual({ type: "STREAK_CHANGED", from: 3, to: 0 });
    const kept = settleOk(input(makeDay("2026-12-07", VN, { windows: [], quota: 0 }), []), T);
    expect(kept.events.map((e) => e.type)).toEqual(["DAY_SETTLED"]);
  });

  it("STREAK-06: an emergency granted during D yields streak 0 at settlement", () => {
    const tasks = [passed(evening, evening), passed(evening, evening)];
    const unlocks = [
      {
        id: "u1",
        status: "expired" as const,
        requestedAt: "2026-12-07T10:25:00.000Z",
        eligibleAt: "2026-12-07T10:55:00.000Z",
        grantedAt: "2026-12-07T11:00:00.000Z",
        expiresAt: "2026-12-07T11:15:00.000Z",
      },
    ];
    const out = settleOk(input(day, tasks, { unlocks, streak: { current: 0, best: 5 } }), T);
    expect(out.state.day.streakAfter).toBe(0);
  });

  it("BANK-01: settlement that brings debt to the threshold bankrupts; events in order", () => {
    const old = Array.from({ length: 4 }, (_, i) =>
      makeTask({ isDebt: true, debtSince: `2026-12-0${i + 1}` }),
    );
    const out = settleOk(input(day, [...old, makeTask(), makeTask()]), T);
    expect(out.events.map((e) => e.type)).toEqual([
      "TASK_DEBTED",
      "TASK_DEBTED",
      "BANKRUPTCY",
      "STREAK_CHANGED",
      "DAY_SETTLED",
    ]);
    expect(openDebts(out.state.tasks)).toHaveLength(0);
    expect(ledgerBalance(out.state.ledger)).toBe(0);
    expect(out.state.lockdowns).toHaveLength(1);
    expect(out.state.day.streakAfter).toBe(0);
  });

  it("DEBT-08: ledger balance equals open debts after settlement and bankruptcy", () => {
    const states = [
      settleOk(input(day, [makeTask()]), T).state,
      settleOk(
        input(
          day,
          Array.from({ length: 6 }, () => makeTask({ isDebt: true, debtSince: "2026-12-06" })),
        ),
        T,
      ).state,
    ];
    for (const s of states) expect(ledgerBalance(s.ledger)).toBe(openDebts(s.tasks).length);
  });
});
