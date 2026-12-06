import { describe, expect, it } from "vitest";
import { type AppealState, requestAppeal, resolveAppeal } from "./appeal";
import { ledgerBalance, openDebts } from "./debt";
import { canSettle, settleDay } from "./settle";
import { daysIn, makeDay, makeSettleState, makeTask, passed } from "./testing";
import { addMinutes } from "./time";
import type { Appeal, LedgerEntry, Session, Submission, Task } from "./types";

const VN = "Asia/Ho_Chi_Minh";
const ctx = { days: daysIn(VN) };
const T = "2026-12-07T17:00:00.000Z"; // T(2026-12-07) in Vietnam
const VERDICT = "2026-12-07T13:40:00.000Z"; // 20:40

const fail = (attemptNo: number, at: string, verifier = "ai_text"): Submission => ({
  attemptNo,
  submittedAt: addMinutes(at, -5),
  verdict: "fail",
  verdictAt: at,
  verifier,
});
const state = (tasks: Task[], over: Partial<AppealState> = {}): AppealState => ({
  tasks,
  ledger: [],
  appeals: [],
  sessions: [],
  ...over,
});
function ok<T>(r: { ok: true; value: T } | { ok: false; code: string }): T {
  if (!r.ok) throw new Error(r.code);
  return r.value;
}
const invariant = (s: AppealState) => ledgerBalance(s.ledger) === openDebts(s.tasks).length;

/** A regular task that failed attempt 2 (DEBT-04 done): failed + scheduled variant + ledger +1 failed. */
function failedTwice(over: Partial<Task> = {}): AppealState {
  const task = makeTask({
    status: "failed",
    attempts: 2,
    submissions: [fail(1, addMinutes(VERDICT, -30)), fail(2, VERDICT)],
    ...over,
  });
  const variant = makeTask({
    status: "scheduled",
    isDebt: true,
    debtSince: task.isDebt ? task.debtSince : "2026-12-07",
    originTaskId: task.id ?? null,
  });
  const ledger: LedgerEntry[] = task.isDebt
    ? [{ taskId: task.id ?? null, delta: 1, reason: "unfinished", at: "2026-12-05T17:00:00.000Z" }]
    : [{ taskId: task.id ?? null, delta: 1, reason: "failed", at: VERDICT }];
  return state([task, variant], { ledger });
}

describe("appeals", () => {
  it("APL-01: winning on a regular task's second attempt reverses DEBT-04", () => {
    let s = failedTwice();
    const id = s.tasks[0]?.id ?? "";
    s = ok(requestAppeal(s, id, ctx, addMinutes(VERDICT, 5))).state;
    expect(s.appeals).toEqual([
      {
        taskId: id,
        attemptNo: 2,
        requestedAt: addMinutes(VERDICT, 5),
        result: null,
        resolvedAt: null,
      },
    ]);
    const out = resolveAppeal(
      s,
      { taskId: id, attemptNo: 2, won: true, resolvedAt: addMinutes(VERDICT, 8) },
      ctx,
    );
    expect(out.state.tasks[0]).toMatchObject({
      status: "passed",
      passedAt: addMinutes(VERDICT, 8),
    });
    expect(out.state.tasks[0]?.submissions[1]).toMatchObject({
      verdict: "pass",
      verdictAt: addMinutes(VERDICT, 8),
    });
    expect(out.state.tasks[1]).toMatchObject({ status: "cancelled", cancelReason: "appeal" });
    expect(out.state.ledger.at(-1)).toEqual({
      taskId: id,
      delta: -1,
      reason: "appeal",
      at: addMinutes(VERDICT, 8),
    });
    expect(out.state.appeals[0]).toMatchObject({
      result: "won",
      resolvedAt: addMinutes(VERDICT, 8),
    });
    expect(out.events).toEqual([{ type: "APPEAL_RESOLVED", taskId: id, won: true }]);
    expect(invariant(out.state)).toBe(true);
  });

  it("APL-01: winning on a failed first attempt moves the task from active to passed", () => {
    const task = makeTask({
      status: "active",
      attempts: 1,
      submissions: [fail(1, VERDICT, "ai_image")],
    });
    let s = ok(requestAppeal(state([task]), task.id ?? "", ctx, addMinutes(VERDICT, 1))).state;
    s = resolveAppeal(
      s,
      { taskId: task.id ?? "", attemptNo: 1, won: true, resolvedAt: addMinutes(VERDICT, 4) },
      ctx,
    ).state;
    expect(s.tasks[0]).toMatchObject({ status: "passed", passedAt: addMinutes(VERDICT, 4) });
    expect(s.ledger).toEqual([]);
  });

  it("APL-01: a lost appeal changes nothing but the appeal", () => {
    let s = failedTwice();
    const id = s.tasks[0]?.id ?? "";
    s = ok(requestAppeal(s, id, ctx, addMinutes(VERDICT, 5))).state;
    const out = resolveAppeal(
      s,
      { taskId: id, attemptNo: 2, won: false, resolvedAt: addMinutes(VERDICT, 8) },
      ctx,
    );
    expect(out.state.tasks).toEqual(s.tasks);
    expect(out.state.appeals[0]?.result).toBe("lost");
    expect(out.events).toEqual([{ type: "APPEAL_RESOLVED", taskId: id, won: false }]);
  });

  it("APL-02: one appeal per rolling 7 days", () => {
    const earlier: Appeal = {
      taskId: "old",
      attemptNo: 1,
      requestedAt: "2026-12-02T10:00:00.000Z",
      result: "lost",
      resolvedAt: "2026-12-02T10:05:00.000Z",
    };
    const s = failedTwice();
    expect(
      requestAppeal(
        { ...s, appeals: [earlier] },
        s.tasks[0]?.id ?? "",
        ctx,
        addMinutes(VERDICT, 5),
      ),
    ).toEqual({
      ok: false,
      code: "APPEAL_LIMIT",
    });
  });

  it("APL-03: leetcode_ac, github_commit and quiz results cannot be appealed", () => {
    for (const verifier of ["leetcode_ac", "github_commit", "quiz"]) {
      const task = makeTask({
        status: "active",
        attempts: 1,
        submissions: [fail(1, VERDICT, verifier)],
      });
      expect(requestAppeal(state([task]), task.id ?? "", ctx, addMinutes(VERDICT, 1))).toEqual({
        ok: false,
        code: "NOT_APPEALABLE",
      });
    }
    expect(requestAppeal(state([]), "missing", ctx, VERDICT)).toEqual({
      ok: false,
      code: "NOT_FOUND",
    });
  });

  it("APL-04: the window closes once another session starts, a retry starts, or T(D) passes", () => {
    const s = failedTwice();
    const id = s.tasks[0]?.id ?? "";
    const session = (taskId: string, startedAt: string): Session => ({
      taskId,
      startedAt,
      endedAt: null,
      violationCount: 0,
      overtimeAt: null,
    });
    const closed = { ok: false, code: "APPEAL_WINDOW_CLOSED" };
    const other = session("someone-else", addMinutes(VERDICT, 2));
    expect(requestAppeal({ ...s, sessions: [other] }, id, ctx, addMinutes(VERDICT, 5))).toEqual(
      closed,
    );
    const task = makeTask({ status: "active", attempts: 1, submissions: [fail(1, VERDICT)] });
    const retry = session(task.id ?? "", addMinutes(VERDICT, 2));
    expect(
      requestAppeal(
        state([task], { sessions: [retry] }),
        task.id ?? "",
        ctx,
        addMinutes(VERDICT, 5),
      ),
    ).toEqual(closed);
    expect(requestAppeal(s, id, ctx, T)).toEqual(closed);
    const before = session("someone-else", addMinutes(VERDICT, -60));
    expect(requestAppeal({ ...s, sessions: [before] }, id, ctx, addMinutes(VERDICT, 5)).ok).toBe(
      true,
    );
  });

  it("APL-05: settlement waits up to 15 minutes for an appeal sent at 23:58; a win counts for D", () => {
    const day = makeDay("2026-12-07", VN); // quota 2
    const done = passed("2026-12-07T13:10:00.000Z", "2026-12-07T13:11:00.000Z");
    const task = makeTask({
      status: "active",
      attempts: 1,
      submissions: [fail(1, "2026-12-07T16:55:00.000Z")],
    });
    const requested = ok(
      requestAppeal(state([done, task]), task.id ?? "", ctx, "2026-12-07T16:58:00.000Z"),
    ).state;
    const settleInput = (s: AppealState) => ({
      ...makeSettleState(day, s.tasks),
      unlocks: [],
      appeals: s.appeals,
    });
    expect(canSettle(settleInput(requested), addMinutes(T, 5))).toBe(false);
    const won = resolveAppeal(
      requested,
      { taskId: task.id ?? "", attemptNo: 1, won: true, resolvedAt: addMinutes(T, 10) },
      ctx,
    ).state;
    const settled = settleDay(settleInput(won), addMinutes(T, 10));
    expect(settled.ok && settled.value.state.day.quotaMet).toBe(true);
  });

  it("APL-05: without a result by T + 15 settlement runs and a later result counts as lost", () => {
    const task = makeTask({
      status: "active",
      attempts: 1,
      submissions: [fail(1, "2026-12-07T16:55:00.000Z")],
    });
    const requested = ok(
      requestAppeal(state([task]), task.id ?? "", ctx, "2026-12-07T16:58:00.000Z"),
    ).state;
    const settleInput = {
      ...makeSettleState(makeDay("2026-12-07", VN), requested.tasks),
      unlocks: [],
      appeals: requested.appeals,
    };
    expect(canSettle(settleInput, addMinutes(T, 15))).toBe(true);
    const late = resolveAppeal(
      requested,
      { taskId: task.id ?? "", attemptNo: 1, won: true, resolvedAt: addMinutes(T, 16) },
      ctx,
    );
    expect(late.state.tasks).toEqual(requested.tasks);
    expect(late.state.appeals[0]?.result).toBe("lost");
    expect(late.events).toEqual([{ type: "APPEAL_RESOLVED", taskId: task.id, won: false }]);
  });

  it("APL-06: winning on a debt task's second attempt pays the debt", () => {
    let s = failedTwice({ isDebt: true, debtSince: "2026-12-05" });
    const id = s.tasks[0]?.id ?? "";
    s = ok(requestAppeal(s, id, ctx, addMinutes(VERDICT, 5))).state;
    const out = resolveAppeal(
      s,
      { taskId: id, attemptNo: 2, won: true, resolvedAt: addMinutes(VERDICT, 8) },
      ctx,
    );
    expect(out.state.tasks[0]).toMatchObject({ status: "passed" });
    expect(out.state.tasks[1]).toMatchObject({ status: "cancelled", cancelReason: "appeal" });
    expect(out.state.ledger.at(-1)).toEqual({
      taskId: id,
      delta: -1,
      reason: "paid",
      at: addMinutes(VERDICT, 8),
    });
    expect(out.events).toEqual([
      { type: "DEBT_PAID", taskId: id },
      { type: "APPEAL_RESOLVED", taskId: id, won: true },
    ]);
    expect(invariant(out.state)).toBe(true);
  });

  it("DEBT-08: a won appeal on a debt task's first attempt keeps the ledger in step", () => {
    const task = makeTask({
      status: "active",
      attempts: 1,
      isDebt: true,
      debtSince: "2026-12-05",
      submissions: [fail(1, VERDICT)],
    });
    const ledger: LedgerEntry[] = [
      { taskId: task.id ?? null, delta: 1, reason: "unfinished", at: "2026-12-05T17:00:00.000Z" },
    ];
    let s = ok(
      requestAppeal(state([task], { ledger }), task.id ?? "", ctx, addMinutes(VERDICT, 1)),
    ).state;
    s = resolveAppeal(
      s,
      { taskId: task.id ?? "", attemptNo: 1, won: true, resolvedAt: addMinutes(VERDICT, 3) },
      ctx,
    ).state;
    expect(s.ledger.at(-1)).toMatchObject({ delta: -1, reason: "paid" });
    expect(invariant(s)).toBe(true);
  });

  it("resolving twice, or a result for a cancelled task, changes nothing more", () => {
    let s = failedTwice();
    const id = s.tasks[0]?.id ?? "";
    s = ok(requestAppeal(s, id, ctx, addMinutes(VERDICT, 5))).state;
    const r = { taskId: id, attemptNo: 2, won: true, resolvedAt: addMinutes(VERDICT, 8) };
    const once = resolveAppeal(s, r, ctx);
    expect(resolveAppeal(once.state, r, ctx)).toEqual({ state: once.state, events: [] });
    const cancelled: AppealState = {
      ...s,
      tasks: s.tasks.map((t) => ({
        ...t,
        status: "cancelled" as const,
        cancelReason: "bankrupt" as const,
      })),
    };
    const out = resolveAppeal(cancelled, r, ctx);
    expect(out.state.tasks.map((t) => t.status)).toEqual(["cancelled", "cancelled"]);
    expect(out.state.ledger).toEqual(s.ledger);
  });
});
