import { APPEALABLE_VERIFIERS, RULES } from "@repo/config";
import { dayFor } from "./days";
import type { DebtState } from "./debt";
import { err, type Output, ok, type Result } from "./result";
import { closeSessions } from "./session";
import { addHours, addMinutes, isBefore } from "./time";
import type { Appeal, CoreEvent, DaySnapshot, Instant, LedgerEntry, Session, Task } from "./types";

export type AppealState = DebtState & { appeals: Appeal[]; sessions: Session[] };
export type AppealContext = { days: DaySnapshot[] };

/** T of the day containing the submission (APL-04): the appeal window closes there. */
function windowEnd(submittedAt: Instant, days: DaySnapshot[]): Instant {
  const day = dayFor(submittedAt, days);
  if (day === null) throw new Error(`No day snapshot for ${submittedAt}`);
  return day.endsAt;
}

/**
 * APL-01..04: appeal the latest submission of a task when an AI verifier failed it. The window
 * closes at T of the submission's day, or once any session starts after the verdict (Q3).
 */
export function requestAppeal(
  state: AppealState,
  taskId: string,
  ctx: AppealContext,
  now: Instant,
): Result<
  Output<AppealState>,
  "NOT_FOUND" | "NOT_APPEALABLE" | "APPEAL_WINDOW_CLOSED" | "APPEAL_LIMIT"
> {
  const task = state.tasks.find((t) => t.id === taskId);
  if (task === undefined) return err("NOT_FOUND");
  const latest = task.submissions.reduce<Task["submissions"][number] | undefined>(
    (a, s) => (a === undefined || s.attemptNo > a.attemptNo ? s : a),
    undefined,
  );
  if (
    latest === undefined ||
    latest.verdict !== "fail" ||
    latest.verdictAt === null ||
    latest.verifier === null ||
    !APPEALABLE_VERIFIERS.includes(latest.verifier)
  ) {
    return err("NOT_APPEALABLE");
  }
  const { verdictAt } = latest;
  if (
    task.status === "cancelled" ||
    !isBefore(now, windowEnd(latest.submittedAt, ctx.days)) ||
    state.sessions.some((s) => !isBefore(s.startedAt, verdictAt))
  ) {
    return err("APPEAL_WINDOW_CLOSED");
  }
  const since = addHours(now, -RULES.ROLLING_WINDOW_H);
  if (state.appeals.some((a) => isBefore(since, a.requestedAt))) return err("APPEAL_LIMIT");
  return ok({
    state: {
      ...state,
      appeals: [
        ...state.appeals,
        { taskId, attemptNo: latest.attemptNo, requestedAt: now, result: null, resolvedAt: null },
      ],
    },
    events: [],
  });
}

export type AppealResult = { taskId: string; attemptNo: number; won: boolean; resolvedAt: Instant };

/**
 * APL-01, 05, 06: apply a regrading result. Results after T + SETTLE_PENDING_GRACE_MIN count as
 * lost (R10). A win passes the submission and reverses the failure: the scheduled variant is
 * cancelled (appeal), a regular task's DEBT-04 debt is reversed (−1 appeal) and a debt task is
 * paid (−1 paid, DEBT_PAID). A cancelled task only records the result. Idempotent.
 */
export function resolveAppeal(
  state: AppealState,
  r: AppealResult,
  ctx: AppealContext,
): Output<AppealState> {
  const appeal = state.appeals.find(
    (a) => a.taskId === r.taskId && a.attemptNo === r.attemptNo && a.result === null,
  );
  const task = state.tasks.find((t) => t.id === r.taskId);
  const submission = task?.submissions.find((s) => s.attemptNo === r.attemptNo);
  if (appeal === undefined || task === undefined || submission === undefined)
    return { state, events: [] };

  const deadline = addMinutes(
    windowEnd(submission.submittedAt, ctx.days),
    RULES.SETTLE_PENDING_GRACE_MIN,
  );
  const won = r.won && !isBefore(deadline, r.resolvedAt);
  const appeals = state.appeals.map((a) =>
    a === appeal
      ? { ...a, result: won ? ("won" as const) : ("lost" as const), resolvedAt: r.resolvedAt }
      : a,
  );
  const resolved: CoreEvent = { type: "APPEAL_RESOLVED", taskId: r.taskId, won };
  if (!won) return { state: { ...state, appeals }, events: [resolved] };

  const submissions = task.submissions.map((s) =>
    s === submission ? { ...s, verdict: "pass" as const, verdictAt: r.resolvedAt } : s,
  );
  if (task.status !== "failed" && task.status !== "active") {
    const tasks = state.tasks.map((t) => (t === task ? { ...t, submissions } : t));
    return { state: { ...state, tasks, appeals }, events: [resolved] };
  }

  const variant =
    task.status === "failed"
      ? state.tasks.find((t) => t.originTaskId === r.taskId && t.status === "scheduled")
      : undefined;
  const tasks = state.tasks.map((t) => {
    if (t === task) return { ...t, submissions, status: "passed" as const, passedAt: r.resolvedAt };
    if (t === variant)
      return { ...t, status: "cancelled" as const, cancelReason: "appeal" as const };
    return t;
  });
  const ledger: LedgerEntry[] = [...state.ledger];
  const events: CoreEvent[] = [];
  // Open debt drops by one when a variant is cancelled (failed task) or an open debt task passes.
  const debtCleared = task.status === "failed" ? variant !== undefined : task.isDebt;
  if (debtCleared) {
    if (task.isDebt) {
      ledger.push({ taskId: r.taskId, delta: -1, reason: "paid", at: r.resolvedAt });
      events.push({ type: "DEBT_PAID", taskId: r.taskId });
    } else {
      ledger.push({ taskId: r.taskId, delta: -1, reason: "appeal", at: r.resolvedAt });
    }
  }
  events.push(resolved);
  const sessions = closeSessions(state.sessions, new Set([r.taskId]), r.resolvedAt);
  return { state: { ...state, tasks, ledger, appeals, sessions }, events };
}

/**
 * APL-05, APL-07: an appeal still pending after T + SETTLE_PENDING_GRACE_MIN of its submission's
 * day can no longer change anything; close it as lost so the task can be started again.
 */
export function expireAppeals(
  state: AppealState,
  ctx: AppealContext,
  now: Instant,
): Output<AppealState> {
  const events: CoreEvent[] = [];
  const appeals = state.appeals.map((a) => {
    if (a.result !== null) return a;
    const submission = state.tasks
      .find((t) => t.id === a.taskId)
      ?.submissions.find((s) => s.attemptNo === a.attemptNo);
    if (submission === undefined) return a;
    const deadline = addMinutes(
      windowEnd(submission.submittedAt, ctx.days),
      RULES.SETTLE_PENDING_GRACE_MIN,
    );
    if (!isBefore(deadline, now)) return a;
    events.push({ type: "APPEAL_RESOLVED", taskId: a.taskId, won: false });
    return { ...a, result: "lost" as const, resolvedAt: now };
  });
  return events.length === 0 ? { state, events } : { state: { ...state, appeals }, events };
}
