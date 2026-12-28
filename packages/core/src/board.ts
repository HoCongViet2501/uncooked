import { RULES } from "@repo/config";
import { type AppealContext, type AppealState, expireAppeals, requestAppeal } from "./appeal";
import { isOpen, openDebts, taskId } from "./debt";
import { tooLate } from "./planner";
import { countQuotaMet } from "./quota-met";
import { openSession, startTask } from "./session";
import { isBefore, toMillis } from "./time";
import type { DayPlanState, DaySnapshot, Instant, Session, Task } from "./types";

type StartError = Extract<ReturnType<typeof startTask>, { ok: false }>["code"];

export type BoardItem = {
  taskId: string;
  /** What starting it now would be refused with; null if it starts, or goes on (BOARD-03). */
  blocked: StartError | null;
  closed: boolean;
};
export type Board = {
  items: BoardItem[];
  /** The task to work on: the one in session, or the first that can start. */
  next: string | null;
  /** Tasks that count toward the quota so far (BOARD-02). */
  done: number;
  debts: number;
};

/** What stands before the first task of the day (BOARD-06). */
export type DayPhase = "not_started" | "planning" | "unplanned" | "open" | "ended";

export function dayPhase(day: DayPlanState, now: Instant): DayPhase {
  if (isBefore(now, day.startsAt)) return "not_started";
  if (!isBefore(now, day.endsAt)) return "ended";
  const last = day.windows.at(-1);
  if (day.plannedAt !== null || last === undefined) return "open";
  return tooLate(last.startsAt, now) ? "unplanned" : "planning";
}

const blockOf = (state: AppealState, id: string, now: Instant): StartError | null => {
  const started = startTask(state, id, now);
  return started.ok ? null : started.code;
};

/** Whether starting this task would work now (BOARD-03). It changes nothing. */
export const startBlock = (
  state: AppealState,
  id: string,
  ctx: AppealContext,
  now: Instant,
): StartError | null => blockOf(expireAppeals(state, ctx, now).state, id, now);

/** BOARD-07: the last session of an active task closed, and nothing was handed in since it began. */
export function leftUnsubmitted(state: AppealState, id: string, now: Instant): boolean {
  const task = state.tasks.find((t) => t.id === id);
  if (task?.status !== "active" || openSession(state, now)?.taskId === id) return false;
  return state.sessions.some(
    (s) =>
      s.taskId === id && task.submissions.every((sub) => isBefore(sub.submittedAt, s.startedAt)),
  );
}

/** BOARD-08: off-task visits ended the last session of a task that waits to be started again. */
export function sessionVoided(state: AppealState, id: string): boolean {
  const last = state.sessions
    .filter((s) => s.taskId === id)
    .reduce<Session | null>((a, s) => (a && isBefore(s.startedAt, a.startedAt) ? a : s), null);
  return (
    last !== null &&
    last.violationCount >= RULES.OFFTASK_VOID_THRESHOLD &&
    state.tasks.find((t) => t.id === id)?.status === "scheduled"
  );
}

/** BOARD-04. */
export const canAppeal = (
  state: AppealState,
  id: string,
  ctx: AppealContext,
  now: Instant,
): boolean => requestAppeal(state, id, ctx, now).ok;

/** BOARD-01 to BOARD-03: what the user sees of the open day. */
export function dayBoard(
  current: AppealState,
  day: DaySnapshot,
  windowOf: (taskId: string) => string | null,
  ctx: AppealContext,
  now: Instant,
): Board {
  const { state } = expireAppeals(current, ctx, now);
  const place = (t: Task) => {
    const at = day.windows.findIndex((w) => w.id === windowOf(taskId(t)));
    return at === -1 ? day.windows.length : at;
  };
  const inOrder = (a: Task, b: Task) =>
    place(a) - place(b) ||
    toMillis(a.createdAt) - toMillis(b.createdAt) ||
    (taskId(a) < taskId(b) ? -1 : 1);
  const decidedToday = (t: Task) =>
    t.submissions.some((s) => s.verdictAt !== null && !isBefore(s.verdictAt, day.startsAt));

  const debts = openDebts(state.tasks);
  const today = state.tasks.filter((t) => t.date === day.date && !t.isDebt && isOpen(t));
  const closed = state.tasks.filter(
    (t) =>
      (t.status === "passed" || t.status === "failed") && (t.date === day.date || decidedToday(t)),
  );
  const items = [...debts, ...today.sort(inOrder), ...closed.sort(inOrder)].map((t) => ({
    taskId: taskId(t),
    blocked: isOpen(t) ? blockOf(state, taskId(t), now) : null,
    closed: !isOpen(t),
  }));
  const startable = items.find((i) => !i.closed && i.blocked === null);
  return {
    items,
    next: openSession(state, now)?.taskId ?? startable?.taskId ?? null,
    done: countQuotaMet(day, state.tasks, now, now),
    debts: debts.length,
  };
}
