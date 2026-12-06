import { inHalfOpen, isBefore } from "./time";
import type { DaySnapshot, Instant } from "./types";

/** The day snapshot containing `at`, or null inside a westward timezone gap (TZ-06, ENF-18). */
export function dayAt(at: Instant, days: DaySnapshot[]): DaySnapshot | null {
  return days.find((d) => inHalfOpen(at, d.startsAt, d.endsAt)) ?? null;
}

/**
 * The day snapshot containing `at`; inside a westward timezone gap (TZ-06) the next day that
 * starts after `at`; null if `at` is past every given day.
 */
export function dayFor(at: Instant, days: DaySnapshot[]): DaySnapshot | null {
  const containing = dayAt(at, days);
  if (containing) return containing;
  const later = days.filter((d) => isBefore(at, d.startsAt));
  return later.reduce<DaySnapshot | null>(
    (best, d) => (best === null || isBefore(d.startsAt, best.startsAt) ? d : best),
    null,
  );
}
