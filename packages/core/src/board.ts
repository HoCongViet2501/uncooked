import { type AppealContext, type AppealState, requestAppeal } from "./appeal";
import { isOpen, openDebts, taskId } from "./debt";
import { countQuotaMet } from "./quota-met";
import { openSession, startTask } from "./session";
import { isBefore, toMillis } from "./time";
import type { DaySnapshot, Instant, Task } from "./types";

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

/** Whether starting this task would work now (BOARD-03). It changes nothing. */
export function startBlock(state: AppealState, id: string, now: Instant): StartError | null {
  const started = startTask(state, id, now);
  return started.ok ? null : started.code;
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
  state: AppealState,
  day: DaySnapshot,
  windowOf: (taskId: string) => string | null,
  now: Instant,
): Board {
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
    blocked: isOpen(t) ? startBlock(state, taskId(t), now) : null,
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
