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

/**
 * FEAS-07 (rules-spec §15): scheduled hours from `from` to `deadline` (both included), minus
 * REST_DAYS_PER_MONTH × days / 30 rest days at the average working-day length.
 */
export function committedHours(
  schedule: ScheduleWindow[],
  from: LocalDate,
  deadline: LocalDate,
): number {
  let days = 0;
  let scheduledHours = 0;
  for (let d = from; d <= deadline; d = addDays(d, 1)) {
    days += 1;
    scheduledHours += hoursOn(schedule, weekdayOf(d));
  }
  const workDays = WEEKDAYS.filter((d) => hoursOn(schedule, d) > 0);
  const weeklyHours = WEEKDAYS.reduce((sum, d) => sum + hoursOn(schedule, d), 0);
  const avgWorkDayHours = workDays.length === 0 ? 0 : weeklyHours / workDays.length;
  const restDays = (RULES.REST_DAYS_PER_MONTH * days) / DAYS_PER_MONTH;
  return scheduledHours - restDays * avgWorkDayHours;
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
