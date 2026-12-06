import { RULES } from "@repo/config";
import { dayFor } from "./days";
import { err, type Output, ok, type Result } from "./result";
import { addMinutes, isBefore, toMillis } from "./time";
import type { CoreEvent, DaySnapshot, Instant, LedgerEntry, Task, TaskStatus } from "./types";

const CLOSED: TaskStatus[] = ["passed", "failed", "cancelled"];

export function isOpen(task: Task): boolean {
  return !CLOSED.includes(task.status);
}

function compareDebtSince(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -1 : 1;
}

/** Open debt tasks, oldest first: debt_since (missing last), then created_at (DEBT-02). */
export function openDebts(tasks: Task[]): Task[] {
  return tasks
    .filter((t) => t.isDebt && isOpen(t))
    .sort(
      (a, b) =>
        compareDebtSince(a.debtSince, b.debtSince) || toMillis(a.createdAt) - toMillis(b.createdAt),
    );
}

export function ledgerBalance(ledger: LedgerEntry[]): number {
  return ledger.reduce((sum, e) => sum + e.delta, 0);
}

export function taskId(task: Task): string {
  if (task.id === undefined) throw new Error("Task has no id yet; insert it before using it");
  return task.id;
}

/** DEBT-01, DEBT-02. */
export function checkStartOrder(
  task: Task,
  tasks: Task[],
): Result<true, "DEBT_FIRST" | "OLDEST_DEBT_FIRST"> {
  const debts = openDebts(tasks);
  const oldest = debts[0];
  if (oldest === undefined) return ok(true);
  if (!task.isDebt) return err("DEBT_FIRST");
  if (oldest.id !== task.id) return err("OLDEST_DEBT_FIRST");
  return ok(true);
}

export type DebtState = { tasks: Task[]; ledger: LedgerEntry[] };
export type Verdict = {
  taskId: string;
  attemptNo: number;
  verdict: "pass" | "fail";
  verdictAt: Instant;
  /** Verifier that decided a failing verdict (ATT-04); defaults to null. */
  verifier?: string | null;
};

/** Day snapshots around a verdict: the task's own day and the day containing the verdict time. */
export type VerdictContext = { days: DaySnapshot[] };

function snapshotOf(date: string, days: DaySnapshot[]): DaySnapshot {
  const day = days.find((d) => d.date === date);
  if (day === undefined) throw new Error(`No day snapshot for ${date}`);
  return day;
}

function dayLabelAt(at: Instant, days: DaySnapshot[]): string {
  const day = dayFor(at, days);
  if (day === null) throw new Error(`No day snapshot for ${at}`);
  return day.date;
}

/**
 * A day-D task whose submission came at or after T(D), or whose verdict came after the settlement
 * wait, is a debt task by the time the verdict applies (SETTLE-07, SETTLE-10), whether or not
 * settlement has run yet. Returns the settlement instant if so.
 */
function lateForItsDay(
  task: Task,
  submittedAt: Instant,
  verdictAt: Instant,
  days: DaySnapshot[],
): Instant | null {
  if (task.isDebt) return null;
  const T = snapshotOf(task.date, days).endsAt;
  const late =
    !isBefore(submittedAt, T) || isBefore(addMinutes(T, RULES.SETTLE_PENDING_GRACE_MIN), verdictAt);
  return late ? T : null;
}

/**
 * Apply a grading result to one submission (matched by attemptNo) of a task (DEBT-03..05).
 * Cancelled tasks only record the verdict (rules-spec §0). Anything already graded is a no-op,
 * so retries and redeliveries change nothing.
 */
export function applyVerdict<S extends DebtState>(
  state: S,
  v: Verdict,
  ctx: VerdictContext,
): Output<S> {
  const index = state.tasks.findIndex((t) => t.id === v.taskId);
  const original = state.tasks[index];
  const pending =
    original?.submissions.findIndex((s) => s.attemptNo === v.attemptNo && s.verdict === null) ?? -1;
  const submission = original?.submissions[pending];
  if (original === undefined || submission === undefined) return { state, events: [] };

  const submissions = original.submissions.map((s, i) =>
    i === pending
      ? { ...s, verdict: v.verdict, verdictAt: v.verdictAt, verifier: v.verifier ?? null }
      : s,
  );
  const tasks = [...state.tasks];
  if (original.status === "cancelled") {
    tasks[index] = { ...original, submissions };
    return { state: { ...state, tasks }, events: [] };
  }
  if (original.status !== "submitted") return { state, events: [] };

  const ledger = [...state.ledger];
  const events: CoreEvent[] = [];
  let task = original;
  const T = lateForItsDay(task, submission.submittedAt, v.verdictAt, ctx.days);
  if (T !== null) {
    task = { ...task, isDebt: true, debtSince: task.date };
    ledger.push({ taskId: v.taskId, delta: 1, reason: "unfinished", at: T });
    events.push({ type: "TASK_DEBTED", taskId: v.taskId, debtSince: task.date });
  }

  if (v.verdict === "pass") {
    tasks[index] = { ...task, submissions, status: "passed", passedAt: v.verdictAt };
    if (task.isDebt) {
      ledger.push({ taskId: v.taskId, delta: -1, reason: "paid", at: v.verdictAt });
      events.push({ type: "DEBT_PAID", taskId: v.taskId });
    }
    return { state: { ...state, tasks, ledger }, events };
  }

  if (task.attempts < RULES.ATTEMPTS_PER_TASK) {
    tasks[index] = { ...task, submissions, status: "active" };
    return { state: { ...state, tasks, ledger }, events };
  }

  const today = dayLabelAt(v.verdictAt, ctx.days);
  const debtSince = task.isDebt ? (task.debtSince ?? today) : today;
  tasks[index] = { ...task, submissions, status: "failed" };
  tasks.push({
    date: today,
    status: "scheduled",
    isDebt: true,
    debtSince,
    originTaskId: v.taskId,
    cancelReason: null,
    attempts: 0,
    createdAt: v.verdictAt,
    passedAt: null,
    allowedDomains: task.allowedDomains,
    submissions: [],
    timeboxMin: task.timeboxMin,
    quizVersion: 0,
  });
  if (!task.isDebt) ledger.push({ taskId: v.taskId, delta: 1, reason: "failed", at: v.verdictAt });
  events.push({ type: "TASK_VARIANT_REQUESTED", originTaskId: v.taskId, debtSince });
  return { state: { ...state, tasks, ledger }, events };
}
