import { RULES } from "@repo/config";
import { checkStartOrder } from "./debt";
import { err, type Output, ok, type Result } from "./result";
import { toMillis } from "./time";
import type { CoreEvent, Instant, Session, Task } from "./types";

export type WorkState = { tasks: Task[]; sessions: Session[] };

const MS_PER_MINUTE = 60_000;

/** The open work session: endedAt is null and its task is active (rules-spec §0). */
export function openSession(state: WorkState): Session | null {
  return (
    state.sessions.find(
      (s) =>
        s.endedAt === null && state.tasks.some((t) => t.id === s.taskId && t.status === "active"),
    ) ?? null
  );
}

/** allowedDomains of the task in the open session (ENF-16, for blockPolicy). */
export function sessionAllowedDomains(state: WorkState): string[] {
  const session = openSession(state);
  return state.tasks.find((t) => t.id === session?.taskId)?.allowedDomains ?? [];
}

/** End the unended sessions of the given tasks at `at` (their task left `active`). */
export function closeSessions(sessions: Session[], taskIds: Set<string>, at: Instant): Session[] {
  return sessions.map((s) =>
    s.endedAt === null && taskIds.has(s.taskId) ? { ...s, endedAt: at } : s,
  );
}

function replaceTask(tasks: Task[], task: Task): Task[] {
  return tasks.map((t) => (t.id === task.id ? task : t));
}

function overtimeReached(session: Session, task: Task, now: Instant): boolean {
  const workedMin = (toMillis(now) - toMillis(session.startedAt)) / MS_PER_MINUTE;
  return session.overtimeAt === null && workedMin >= RULES.OVERTIME_FACTOR * task.timeboxMin;
}

/**
 * Start (or resume) a task. SESS-01 checks the open session, not `status = active`; DEBT-01/02
 * apply to every start. Starting the task of the open session again changes nothing. Sessions
 * left open on tasks that are no longer active are closed. ATT-03: quizVersion = attempts + 1.
 */
export function startTask(
  state: WorkState,
  taskId: string,
  now: Instant,
): Result<
  Output<WorkState>,
  "NOT_FOUND" | "NOT_STARTABLE" | "ANOTHER_TASK_ACTIVE" | "DEBT_FIRST" | "OLDEST_DEBT_FIRST"
> {
  const task = state.tasks.find((t) => t.id === taskId);
  if (task === undefined) return err("NOT_FOUND");
  const open = openSession(state);
  if (open?.taskId === taskId) return ok({ state, events: [] });
  if (task.status !== "scheduled" && task.status !== "active") return err("NOT_STARTABLE");
  if (open !== null) return err("ANOTHER_TASK_ACTIVE");
  const order = checkStartOrder(task, state.tasks);
  if (!order.ok) return err(order.code);

  // A stale session's real end is unknown: close it at its start so it covers no window (SESS-03).
  const sessions = state.sessions.map((s) =>
    s.endedAt === null ? { ...s, endedAt: s.startedAt } : s,
  );
  sessions.push({ taskId, startedAt: now, endedAt: null, violationCount: 0, overtimeAt: null });
  const started: Task = { ...task, status: "active", quizVersion: task.attempts + 1 };
  return ok({ state: { tasks: replaceTask(state.tasks, started), sessions }, events: [] });
}

/** Submit evidence from the open session: attempts + 1, a pending submission, session ends. */
export function submitTask(
  state: WorkState,
  taskId: string,
  now: Instant,
): Result<Output<WorkState>, "NOT_FOUND" | "NOT_IN_SESSION"> {
  const task = state.tasks.find((t) => t.id === taskId);
  if (task === undefined) return err("NOT_FOUND");
  const open = openSession(state);
  if (open === null || open.taskId !== taskId) return err("NOT_IN_SESSION");

  const events: CoreEvent[] = [];
  const overtime = overtimeReached(open, task, now);
  if (overtime) events.push({ type: "OVERTIME_FLAGGED", taskId });
  const attemptNo = task.attempts + 1;
  const submitted: Task = {
    ...task,
    status: "submitted",
    attempts: attemptNo,
    submissions: [
      ...task.submissions,
      { attemptNo, submittedAt: now, verdict: null, verdictAt: null, verifier: null },
    ],
  };
  const sessions = state.sessions.map((s) =>
    s === open ? { ...s, endedAt: now, overtimeAt: overtime ? now : s.overtimeAt } : s,
  );
  return ok({ state: { tasks: replaceTask(state.tasks, submitted), sessions }, events });
}

/**
 * SESS-04..06: an off-task domain during the open session is a violation; the
 * OFFTASK_VOID_THRESHOLD-th voids the session (task back to scheduled, attempts unchanged).
 * Without an open session nothing happens (blocking is ENF's job).
 */
export function recordOffTask(state: WorkState, domain: string, now: Instant): Output<WorkState> {
  const open = openSession(state);
  if (open === null) return { state, events: [] };
  const count = open.violationCount + 1;
  const events: CoreEvent[] = [
    {
      type: "VIOLATION",
      kind: "off_task",
      key: `${open.taskId}:${open.startedAt}:${count}`,
      taskId: open.taskId,
      domain,
      count,
    },
  ];
  const voided = count >= RULES.OFFTASK_VOID_THRESHOLD;
  const sessions = state.sessions.map((s) =>
    s === open ? { ...s, violationCount: count, endedAt: voided ? now : null } : s,
  );
  if (!voided) return { state: { ...state, sessions }, events };
  events.push({ type: "SESSION_VOIDED", taskId: open.taskId });
  const tasks = state.tasks.map((t) =>
    t.id === open.taskId ? { ...t, status: "scheduled" as const } : t,
  );
  return { state: { tasks, sessions }, events };
}

/** SESS-07: flag overtime once per session at OVERTIME_FACTOR × timebox. */
export function sessionTick(state: WorkState, now: Instant): Output<WorkState> {
  const open = openSession(state);
  const task = state.tasks.find((t) => t.id === open?.taskId);
  if (open === null || task === undefined || !overtimeReached(open, task, now))
    return { state, events: [] };
  return {
    state: {
      ...state,
      sessions: state.sessions.map((s) => (s === open ? { ...s, overtimeAt: now } : s)),
    },
    events: [{ type: "OVERTIME_FLAGGED", taskId: open.taskId }],
  };
}

/** ATT-04: a submission passes only if every verifier passes; the first failing one is recorded. */
export function combineVerifierResults(results: { verifier: string; verdict: "pass" | "fail" }[]): {
  verdict: "pass" | "fail";
  verifier: string | null;
} {
  if (results.length === 0) throw new Error("A submission needs at least one verifier result");
  const failed = results.find((r) => r.verdict === "fail");
  return failed
    ? { verdict: "fail", verifier: failed.verifier }
    : { verdict: "pass", verifier: null };
}
