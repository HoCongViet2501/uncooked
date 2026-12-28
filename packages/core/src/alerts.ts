import { RULES } from "@repo/config";
import { openSession, sessionEnd } from "./session";
import { addMinutes, inHalfOpen, isBefore, toMillis } from "./time";
import type { CoreEvent, DaySnapshot, Instant, Session, Task } from "./types";

export type AlertInput = { today: DaySnapshot | null; tasks: Task[]; sessions: Session[] };

/** The window containing `now`, if there is work left for it. */
export function windowDuty(input: AlertInput, now: Instant) {
  const { today, tasks, sessions } = input;
  if (today === null || today.quota === 0) return null;
  const w = today.windows.find((x) => inHalfOpen(now, x.startsAt, x.endsAt));
  // A late plan gives no tasks to a window that is well under way (PLAN-12).
  if (w === undefined || w.tasks === 0) return null;
  if (!tasks.some((t) => isToDo(t) && belongsTo(t, today))) return null;
  return {
    date: today.date,
    window: w,
    key: `${today.date}:${w.id}`,
    // A session covers [startedAt, end): stale sessions cover nothing, lapsed ones end at the lapse.
    startedBefore: (at: Instant) =>
      sessions.some((s) => {
        const end = sessionEnd(s, tasks);
        return end !== null && isBefore(s.startedAt, at) && isBefore(w.startsAt, end);
      }),
  };
}
const isToDo = (t: Task) => t.status === "scheduled" || t.status === "active";
export const belongsTo = (t: Task, day: DaySnapshot | null) => t.isDebt || t.date === day?.date;

/**
 * SESS-02, 03, 09, 10, 11: reminders and late starts for the window containing `now`. These are
 * due signals: the same event (same key) comes back on every call while due, and the API writes
 * them idempotently by key.
 */
export function windowAlerts(input: AlertInput, now: Instant): CoreEvent[] {
  const { tasks, sessions } = input;
  const duty = windowDuty(input, now);
  if (duty === null) return [];
  const { date, window: w, key, startedBefore } = duty;
  const events: CoreEvent[] = [];
  const lateAt = addMinutes(w.startsAt, RULES.START_VIOLATION_MIN);
  if (!isBefore(now, lateAt)) {
    if (!startedBefore(lateAt))
      events.push({ type: "VIOLATION", kind: "late_start", key, date, windowId: w.id });
  } else if (
    !isBefore(now, addMinutes(w.startsAt, RULES.START_REMIND_MIN)) &&
    !startedBefore(now)
  ) {
    events.push({ type: "REMIND_START", date, windowId: w.id, key });
  }

  if (openSession({ tasks, sessions }, now) === null) {
    const lastEnd = sessions
      .map((s) => sessionEnd(s, tasks))
      .filter((e): e is Instant => e !== null && inHalfOpen(e, w.startsAt, now))
      .reduce<Instant | null>((a, e) => (a === null || toMillis(e) > toMillis(a) ? e : a), null);
    if (lastEnd !== null && !isBefore(now, addMinutes(lastEnd, RULES.IDLE_REMIND_MIN)))
      events.push({
        type: "IDLE_REMIND",
        date,
        windowId: w.id,
        key: `${key}:${lastEnd}`,
        since: lastEnd,
      });
  }
  return events;
}
