import { RULES } from "@repo/config";
import { IANAZone } from "luxon";
import { isValidTimezone } from "./profile";
import { err, type Output, ok, type Result } from "./result";
import { addHours, isBefore, localDate, toMillis } from "./time";
import type { CoreEvent, DaySnapshot, Instant, TimezoneChange } from "./types";

/** The profile zone in force at `at`: the latest change with effective_at ≤ at, else the base. */
export function timezoneAt(baseTz: string, changes: TimezoneChange[], at: Instant): string {
  const due = changes
    .filter((c) => !isBefore(at, c.effectiveAt))
    .sort(
      (a, b) =>
        toMillis(a.effectiveAt) - toMillis(b.effectiveAt) ||
        toMillis(a.requestedAt) - toMillis(b.requestedAt),
    );
  return due.at(-1)?.toTz ?? baseTz;
}

const month = (at: Instant, tz: string): string => localDate(at, tz).slice(0, 7);

/**
 * TZ-01, TZ-02: a change takes effect at T of today's snapshot (`dayFor(now, days)`); the day in
 * progress still settles in the old zone. Limit counted by local month of effective_at.
 */
export function requestTimezoneChange(
  input: { baseTz: string; changes: TimezoneChange[]; today: DaySnapshot },
  toTz: string,
  now: Instant,
): Result<
  Output<TimezoneChange[]>,
  "NOT_TODAY" | "INVALID_TIMEZONE" | "SAME_TIMEZONE" | "CHANGE_PENDING" | "TZ_LIMIT"
> {
  if (!isBefore(now, input.today.endsAt)) return err("NOT_TODAY");
  if (!isValidTimezone(toTz)) return err("INVALID_TIMEZONE");
  const current = timezoneAt(input.baseTz, input.changes, now);
  if (toTz === current) return err("SAME_TIMEZONE");
  if (input.changes.some((c) => isBefore(now, c.effectiveAt))) return err("CHANGE_PENDING");
  const effectiveAt = input.today.endsAt;
  const target = month(effectiveAt, current);
  const used = input.changes.filter((c) => month(c.effectiveAt, c.fromTz) === target).length;
  if (used >= RULES.TZ_CHANGES_PER_MONTH) return err("TZ_LIMIT");
  return ok({
    state: [...input.changes, { fromTz: current, toTz, requestedAt: now, effectiveAt }],
    events: [{ type: "TZ_CHANGE_SCHEDULED", toTz, effectiveAt }],
  });
}

const MONTH_H = 30 * 24;
const CHECKED_MONTHS = 12;

/** Whether two zones show the same time now and through the year; names have aliases. */
function sameTime(a: string, b: string, now: Instant): boolean {
  const zones = [IANAZone.create(a), IANAZone.create(b)] as const;
  return Array.from({ length: CHECKED_MONTHS + 1 }, (_, i) =>
    toMillis(addHours(now, i * MONTH_H)),
  ).every((at) => zones[0].offset(at) === zones[1].offset(at));
}

/** TZ-03: the device zone differs from the profile; ask the user, never change it automatically. */
export function checkTimezoneMismatch(
  profileTz: string,
  deviceTz: string,
  now: Instant,
): CoreEvent[] {
  if (!IANAZone.isValidZone(deviceTz) || sameTime(profileTz, deviceTz, now)) return [];
  return [{ type: "TZ_MISMATCH", profileTz, deviceTz }];
}
