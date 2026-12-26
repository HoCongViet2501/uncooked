import { GRADING, RULES } from "@repo/config";
import { checkStartOrder } from "./debt";
import { err, type Output, ok, type Result } from "./result";
import { addHours, addMinutes, isBefore } from "./time";
import type { Appeal, CoreEvent, Instant, Session, Task } from "./types";

export type WorkState = { tasks: Task[]; sessions: Session[] };

const taskOf = (state: WorkState, s: Session): Task | undefined =>
  state.tasks.find((t) => t.id === s.taskId);

/** SESS-12: how long a session of this task may last. */
export const sessionLimitMin = (task: Pick<Task, "timeboxMin">): number =>
  RULES.OVERTIME_FACTOR * task.timeboxMin;

/** SESS-12: a session lapses at OVERTIME_FACTOR × timebox after it started. */
export function sessionLapsesAt(session: Session, task: Task): Instant {
  return addMinutes(session.startedAt, sessionLimitMin(task));
}

/**
 * When a session stops covering time: its endedAt; for an unended session of an active task its
 * lapse time; null for an unended session whose task left `active` (stale, covers nothing).
 */
export function sessionEnd(session: Session, tasks: Task[]): Instant | null {
  if (session.endedAt !== null) return session.endedAt;
  const task = tasks.find((t) => t.id === session.taskId);
  return task?.status === "active" ? sessionLapsesAt(session, task) : null;
}

/** The open work session at `now`: unended, task active, not lapsed (rules-spec §0, SESS-12). */
export function openSession(state: WorkState, now: Instant): Session | null {
  return (
    state.sessions.find((s) => {
      const task = taskOf(state, s);
      return (
        s.endedAt === null && task?.status === "active" && isBefore(now, sessionLapsesAt(s, task))
      );
    }) ?? null
  );
}

/** allowedDomains of the task in the open session (ENF-16, for blockPolicy). */
export function sessionAllowedDomains(state: WorkState, now: Instant): string[] {
  const session = openSession(state, now);
  return state.tasks.find((t) => t.id === session?.taskId)?.allowedDomains ?? [];
}

/** End the unended sessions of the given tasks at `at` (their task left `active`). */
export function closeSessions(sessions: Session[], taskIds: Set<string>, at: Instant): Session[] {
  return sessions.map((s) =>
    s.endedAt === null && taskIds.has(s.taskId) ? { ...s, endedAt: at } : s,
  );
}

/**
 * Close every unended session that is no longer open at `now`: a lapsed one ends at its lapse
 * time with overtime flagged (SESS-07, SESS-12); a stale one (task left `active` without closing
 * it) ends at its own start, so it covers no window.
 */
function closeFinishedSessions(state: WorkState, now: Instant): Output<Session[]> {
  const events: CoreEvent[] = [];
  let changed = false;
  const sessions = state.sessions.map((s) => {
    if (s.endedAt !== null) return s;
    const task = taskOf(state, s);
    if (task?.status !== "active") {
      changed = true;
      return { ...s, endedAt: s.startedAt };
    }
    const lapse = sessionLapsesAt(s, task);
    if (isBefore(now, lapse)) return s;
    changed = true;
    events.push({ type: "OVERTIME_FLAGGED", taskId: s.taskId });
    return { ...s, endedAt: lapse, overtimeAt: lapse };
  });
  return { state: changed ? sessions : state.sessions, events };
}

/** VER-13: the AI quota is shared, so one user cannot hand in without end. */
function attemptsUsedUp(tasks: Task[], now: Instant): boolean {
  const since = addHours(now, -24);
  const recent = tasks.flatMap((t) => t.submissions).filter((s) => isBefore(since, s.submittedAt));
  return recent.length >= GRADING.ATTEMPTS_PER_DAY;
}

function replaceTask(tasks: Task[], task: Task): Task[] {
  return tasks.map((t) => (t.id === task.id ? task : t));
}

/**
 * Start (or resume) a task. SESS-01 checks the open session, not `status = active`; DEBT-01/02
 * apply to every start; APL-07 blocks a task (or its variant) under a pending appeal. Starting the
 * task of the open session again changes nothing. Finished sessions are closed first (SESS-12).
 * ATT-03: quizVersion = attempts + 1.
 */
export function startTask<S extends WorkState & { appeals: Appeal[] }>(
  state: S,
  taskId: string,
  now: Instant,
): Result<
  Output<S>,
  | "NOT_FOUND"
  | "NOT_STARTABLE"
  | "APPEAL_PENDING"
  | "ANOTHER_TASK_ACTIVE"
  | "DEBT_FIRST"
  | "OLDEST_DEBT_FIRST"
  | "ATTEMPT_LIMIT"
> {
  const task = state.tasks.find((t) => t.id === taskId);
  if (task === undefined) return err("NOT_FOUND");
  const open = openSession(state, now);
  if (open?.taskId === taskId) return ok({ state, events: [] });
  if (task.status !== "scheduled" && task.status !== "active") return err("NOT_STARTABLE");
  const appealed = new Set([taskId, task.originTaskId]);
  if (state.appeals.some((a) => a.result === null && appealed.has(a.taskId)))
    return err("APPEAL_PENDING");
  if (open !== null) return err("ANOTHER_TASK_ACTIVE");
  const order = checkStartOrder(task, state.tasks);
  if (!order.ok) return err(order.code);
  if (attemptsUsedUp(state.tasks, now)) return err("ATTEMPT_LIMIT");

  const closed = closeFinishedSessions(state, now);
  const sessions = [
    ...closed.state,
    { taskId, startedAt: now, endedAt: null, violationCount: 0, overtimeAt: null },
  ];
  const started: Task = { ...task, status: "active", quizVersion: task.attempts + 1 };
  return ok({
    state: { ...state, tasks: replaceTask(state.tasks, started), sessions },
    events: closed.events,
  });
}

/** Submit evidence from the open session: attempts + 1, a pending submission, session ends. */
export function submitTask<S extends WorkState>(
  state: S,
  taskId: string,
  now: Instant,
): Result<Output<S>, "NOT_FOUND" | "NOT_IN_SESSION"> {
  const task = state.tasks.find((t) => t.id === taskId);
  if (task === undefined) return err("NOT_FOUND");
  const open = openSession(state, now);
  if (open === null || open.taskId !== taskId) return err("NOT_IN_SESSION");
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
  const sessions = state.sessions.map((s) => (s === open ? { ...s, endedAt: now } : s));
  return ok({
    state: { ...state, tasks: replaceTask(state.tasks, submitted), sessions },
    events: [],
  });
}

/**
 * SESS-04..06: an off-task domain during the open session is a violation; the
 * OFFTASK_VOID_THRESHOLD-th voids the session (task back to scheduled, attempts unchanged).
 * Without an open session nothing happens (blocking is ENF's job).
 */
export function recordOffTask<S extends WorkState>(
  state: S,
  domain: string,
  now: Instant,
): Output<S> {
  const open = openSession(state, now);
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
  return { state: { ...state, tasks, sessions }, events };
}

/** SESS-07, SESS-12: close lapsed sessions at their lapse time and flag overtime once each. */
export function sessionTick<S extends WorkState>(state: S, now: Instant): Output<S> {
  const closed = closeFinishedSessions(state, now);
  if (closed.state === state.sessions) return { state, events: [] };
  return { state: { ...state, sessions: closed.state }, events: closed.events };
}
