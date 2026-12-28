import { RULES } from "@repo/config";
import { type ScheduleError, validateSchedule } from "./quota";
import { err, ok, type Result } from "./result";
import { addDays, daysBetween, nominalMinutes, weekdayOf } from "./time";
import type { LocalDate, ProtectedBlock, ScheduleWindow, Weekday } from "./types";

const MINUTES_PER_HOUR = 60;
const DAYS_PER_MONTH = 30;
const WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

function hoursOn(schedule: ScheduleWindow[], weekday: Weekday): number {
  return (
    schedule
      .filter((w) => w.weekday === weekday)
      .reduce((sum, w) => sum + nominalMinutes(w.start, w.end), 0) / MINUTES_PER_HOUR
  );
}

/** FEAS-07 (rules-spec §15): committed hours after each of `days` days, the first one `from`. */
function* committedByDay(
  schedule: ScheduleWindow[],
  from: LocalDate,
  days: number,
): Generator<{ day: number; hours: number }> {
  const hours = WEEKDAYS.map((d) => hoursOn(schedule, d));
  const working = hours.filter((h) => h > 0);
  const avgWorkDayHours =
    working.length === 0 ? 0 : working.reduce((sum, h) => sum + h, 0) / working.length;
  const first = weekdayOf(from) - 1;
  let scheduledHours = 0;
  for (let day = 1; day <= days; day++) {
    scheduledHours += hours[(first + day - 1) % WEEKDAYS.length] ?? 0;
    const restDays = (RULES.REST_DAYS_PER_MONTH * day) / DAYS_PER_MONTH;
    yield { day, hours: scheduledHours - restDays * avgWorkDayHours };
  }
}

/** Scheduled hours minus REST_DAYS_PER_MONTH × days / 30 rest days of average length (FEAS-07). */
export function committedHours(
  schedule: ScheduleWindow[],
  from: LocalDate,
  deadline: LocalDate,
): number {
  let total = 0;
  for (const { hours } of committedByDay(schedule, from, daysBetween(from, deadline) + 1))
    total = hours;
  return total;
}

/** ONB-12: the first deadline in [earliest, latest] with at least `needed` committed hours. */
export function earliestDeadline(
  schedule: ScheduleWindow[],
  needed: number,
  range: { from: LocalDate; earliest: LocalDate; latest: LocalDate },
): LocalDate | null {
  const { from, earliest, latest } = range;
  const firstDay = daysBetween(from, earliest) + 1;
  for (const { day, hours } of committedByDay(schedule, from, daysBetween(from, latest) + 1))
    if (day >= firstDay && hours >= needed) return addDays(from, day - 1);
  return null;
}

/** A settled day: hours of its windows with tasks, and how many of the `quota` tasks passed. */
export type WorkedDay = { hours: number; quota: number; passed: number };

/** JOB-02: what is left of the estimate for the whole goal after the days that were worked. */
export function remainingEstimate(
  estimate: { minHours: number; maxHours: number },
  days: WorkedDay[],
): { minHours: number; maxHours: number } {
  const done = days.reduce(
    (sum, d) => sum + (d.quota > 0 ? d.hours * Math.min(1, d.passed / d.quota) : 0),
    0,
  );
  return {
    minHours: Math.max(0, estimate.minHours - done),
    maxHours: Math.max(0, estimate.maxHours - done),
  };
}

export type FeasibilityInput = {
  estimate: { minHours: number; maxHours: number };
  schedule: ScheduleWindow[];
  protectedBlocks: ProtectedBlock[];
  from: LocalDate;
  deadline: LocalDate;
};

export type Feasibility = {
  verdict: "ok" | "ok_with_warning" | "reject";
  reason: ScheduleError | "INSUFFICIENT_HOURS" | null;
  committedHours: number;
};

/** FEAS-01..06: schedule rules first, then committed hours against the AI estimate [min, max]. */
export function checkFeasibility(input: FeasibilityInput): Result<Feasibility, "INVALID_ESTIMATE"> {
  const { minHours, maxHours } = input.estimate;
  if (
    !Number.isFinite(minHours) ||
    !Number.isFinite(maxHours) ||
    minHours < 0 ||
    minHours > maxHours
  )
    return err("INVALID_ESTIMATE");
  const hours = committedHours(input.schedule, input.from, input.deadline);
  const schedule = validateSchedule(input.schedule, input.protectedBlocks);
  if (!schedule.ok) return ok({ verdict: "reject", reason: schedule.code, committedHours: hours });
  if (hours < minHours)
    return ok({ verdict: "reject", reason: "INSUFFICIENT_HOURS", committedHours: hours });
  const verdict = hours < (minHours + maxHours) / 2 ? "ok_with_warning" : "ok";
  return ok({ verdict, reason: null, committedHours: hours });
}
