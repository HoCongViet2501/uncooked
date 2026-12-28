import type { LocalTime } from "@repo/config";
import { DateTime } from "luxon";
import type { Instant, LocalDate, Weekday } from "./types";

const MIDNIGHT_END: LocalTime = "24:00";

function fromInstant(at: Instant): DateTime {
  const dt = DateTime.fromISO(at, { zone: "utc" });
  if (!dt.isValid) throw new Error(`Invalid instant: ${at}`);
  return dt;
}

function toInstant(dt: DateTime): Instant {
  const iso = dt.toUTC().toISO();
  if (iso === null) throw new Error("Invalid DateTime");
  return iso;
}

function fromDate(date: LocalDate, zone: string): DateTime {
  const dt = DateTime.fromISO(date, { zone });
  if (!dt.isValid) throw new Error(`Invalid date ${date} or zone ${zone}`);
  return dt;
}

export function toMillis(at: Instant): number {
  return fromInstant(at).toMillis();
}

/** Calendar date of `now` in zone `tz`. */
export function localDate(now: Instant, tz: string): LocalDate {
  return fromInstant(now).setZone(tz).toISODate() as LocalDate;
}

/** A real calendar date written as YYYY-MM-DD. */
export function isValidDate(date: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && DateTime.fromISO(date, { zone: "utc" }).isValid;
}

export function weekdayOf(date: LocalDate): Weekday {
  return fromDate(date, "utc").weekday as Weekday;
}

/** ISO week: from Monday to Sunday. */
export function weekNumber(date: LocalDate): number {
  return fromDate(date, "utc").weekNumber;
}

export function addDays(date: LocalDate, n: number): LocalDate {
  return fromDate(date, "utc").plus({ days: n }).toISODate() as LocalDate;
}

/** Calendar days from `from` to `to` (negative if `to` is earlier); no DST effect. */
export function daysBetween(from: LocalDate, to: LocalDate): number {
  return fromDate(to, "utc").diff(fromDate(from, "utc"), "days").days;
}

/** 00:00 of `date` in `tz`; an ambiguous midnight takes the earlier occurrence (QUOTA-14). */
export function localMidnight(date: LocalDate, tz: string): Instant {
  return toInstant(earliestOccurrence(fromDate(date, tz).startOf("day")));
}

/** T(D): 00:00 of D+1 in the snapshot zone (rules-spec §4). */
export function settlementInstant(date: LocalDate, tz: string): Instant {
  return localMidnight(addDays(date, 1), tz);
}

/** DST shifts are 30 or 60 minutes; used to find the earlier occurrence of an ambiguous time. */
const DST_SHIFTS_MIN = [60, 30];

/** The earlier instant with the same wall-clock date and time, if the time occurs twice. */
function earliestOccurrence(dt: DateTime): DateTime {
  for (const shift of DST_SHIFTS_MIN) {
    const earlier: DateTime = dt.minus({ minutes: shift });
    // Numeric comparison: formatted strings depend on the default locale's digits.
    if (
      earlier.toISODate() === dt.toISODate() &&
      earlier.hour === dt.hour &&
      earlier.minute === dt.minute
    ) {
      return earlier;
    }
  }
  return dt;
}

/**
 * Real instant of a wall-clock time. Nonexistent times shift forward (Luxon); ambiguous times
 * (DST end) take the earlier occurrence, so a window keeps its real length (QUOTA-14).
 * "24:00" means the next local midnight.
 */
export function localTimeToInstant(date: LocalDate, time: LocalTime, tz: string): Instant {
  if (time === MIDNIGHT_END) return localMidnight(addDays(date, 1), tz);
  const dt = DateTime.fromISO(`${date}T${time}`, { zone: tz });
  if (!dt.isValid) throw new Error(`Invalid local time ${date}T${time} in ${tz}`);
  return toInstant(earliestOccurrence(dt));
}

export function minutesOfDay(time: LocalTime): number {
  const [h, m] = time.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** Nominal length from the weekly schedule, independent of DST (QUOTA-14). */
export function nominalMinutes(start: LocalTime, end: LocalTime): number {
  return minutesOfDay(end) - minutesOfDay(start);
}

export function addMillis(at: Instant, ms: number): Instant {
  return toInstant(fromInstant(at).plus({ milliseconds: ms }));
}

export function addMinutes(at: Instant, minutes: number): Instant {
  return toInstant(fromInstant(at).plus({ minutes }));
}

export function addHours(at: Instant, hours: number): Instant {
  return toInstant(fromInstant(at).plus({ hours }));
}

export function isBefore(a: Instant, b: Instant): boolean {
  return toMillis(a) < toMillis(b);
}

/** at ∈ [start, end) (rules-spec §0). */
export function inHalfOpen(at: Instant, start: Instant, end: Instant): boolean {
  const t = toMillis(at);
  return t >= toMillis(start) && t < toMillis(end);
}
