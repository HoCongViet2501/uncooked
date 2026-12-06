import { RULES } from "@repo/config";
import { openSession, sessionEnd } from "./session";
import { addMinutes, inHalfOpen, isBefore, toMillis } from "./time";
import type { CoreEvent, DaySnapshot, Instant, Session, Task } from "./types";

export type AlertInput = { today: DaySnapshot | null; tasks: Task[]; sessions: Session[] };

/**
 * SESS-02, 03, 09, 10, 11: reminders and late starts for the window containing `now`. These are
 * due signals: the same event (same key) comes back on every call while due, and the API writes
 * them idempotently by key.
 */
export function windowAlerts(input: AlertInput, now: Instant): CoreEvent[] {
  const { today, tasks, sessions } = input;
  if (today === null || today.quota === 0) return [];
  const w = today.windows.find((x) => inHalfOpen(now, x.startsAt, x.endsAt));
  if (w === undefined) return [];
  const workLeft = tasks.some(
    (t) =>
      (t.status === "scheduled" || t.status === "active") && (t.isDebt || t.date === today.date),
  );
  if (!workLeft) return [];

  const key = `${today.date}:${w.id}`;
  // A session covers [startedAt, end): stale sessions cover nothing, lapsed ones end at the lapse.
  const startedBefore = (at: Instant) =>
    sessions.some((s) => {
      const end = sessionEnd(s, tasks);
      return end !== null && isBefore(s.startedAt, at) && isBefore(w.startsAt, end);
    });
  const events: CoreEvent[] = [];
  const lateAt = addMinutes(w.startsAt, RULES.START_VIOLATION_MIN);
  if (!isBefore(now, lateAt)) {
    if (!startedBefore(lateAt))
      events.push({ type: "VIOLATION", kind: "late_start", key, date: today.date, windowId: w.id });
  } else if (
    !isBefore(now, addMinutes(w.startsAt, RULES.START_REMIND_MIN)) &&
    !startedBefore(now)
  ) {
    events.push({ type: "REMIND_START", date: today.date, windowId: w.id, key });
  }

  if (openSession({ tasks, sessions }, now) === null) {
    const lastEnd = sessions
      .map((s) => sessionEnd(s, tasks))
      .filter((e): e is Instant => e !== null && inHalfOpen(e, w.startsAt, now))
      .reduce<Instant | null>((a, e) => (a === null || toMillis(e) > toMillis(a) ? e : a), null);
    if (lastEnd !== null && !isBefore(now, addMinutes(lastEnd, RULES.IDLE_REMIND_MIN)))
      events.push({
        type: "IDLE_REMIND",
        date: today.date,
        windowId: w.id,
        key: `${key}:${lastEnd}`,
      });
  }
  return events;
}
