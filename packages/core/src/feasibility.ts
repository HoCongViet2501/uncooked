import { RULES } from "@repo/config";
import { type ScheduleError, validateSchedule } from "./quota";
import { err, ok, type Result } from "./result";
import { addDays, nominalMinutes, weekdayOf } from "./time";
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

/** FEAS-07 (rules-spec §15): committed hours after each day from `from` to `to`, both included. */
function* committedByDay(
  schedule: ScheduleWindow[],
  from: LocalDate,
  to: LocalDate,
): Generator<{ date: LocalDate; hours: number }> {
  const hours = new Map(WEEKDAYS.map((d) => [d, hoursOn(schedule, d)]));
  const working = [...hours.values()].filter((h) => h > 0);
  const avgWorkDayHours =
    working.length === 0 ? 0 : working.reduce((sum, h) => sum + h, 0) / working.length;
  let days = 0;
  let scheduledHours = 0;
  for (let date = from; date <= to; date = addDays(date, 1)) {
    days += 1;
    scheduledHours += hours.get(weekdayOf(date)) ?? 0;
    const restDays = (RULES.REST_DAYS_PER_MONTH * days) / DAYS_PER_MONTH;
    yield { date, hours: scheduledHours - restDays * avgWorkDayHours };
  }
}

/** Scheduled hours minus REST_DAYS_PER_MONTH × days / 30 rest days of average length (FEAS-07). */
export function committedHours(
  schedule: ScheduleWindow[],
  from: LocalDate,
  deadline: LocalDate,
): number {
  let total = 0;
  for (const { hours } of committedByDay(schedule, from, deadline)) total = hours;
  return total;
}

/** ONB-12: the first deadline in [earliest, latest] with at least `needed` committed hours. */
export function earliestDeadline(
  schedule: ScheduleWindow[],
  needed: number,
  range: { from: LocalDate; earliest: LocalDate; latest: LocalDate },
): LocalDate | null {
  for (const { date, hours } of committedByDay(schedule, range.from, range.latest))
    if (date >= range.earliest && hours >= needed) return date;
  return null;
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
