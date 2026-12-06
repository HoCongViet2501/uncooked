import { RULES } from "@repo/config";
import { err, ok, type Result } from "./result";
import { minutesOfDay, nominalMinutes } from "./time";
import type { LocalTime, ProtectedBlock, ScheduleWindow, Weekday } from "./types";

const MINUTES_PER_HOUR = 60;
const DAYS_PER_WEEK = 7;
const WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

/** QUOTA formula: max(1, floor(nominal hours × tasksPerHour)). */
export function tasksForWindow(start: LocalTime, end: LocalTime, tasksPerHour: number): number {
  const hours = nominalMinutes(start, end) / MINUTES_PER_HOUR;
  return Math.max(1, Math.floor(hours * tasksPerHour));
}

export function quotaForDay(
  schedule: ScheduleWindow[],
  weekday: Weekday,
  tasksPerHour: number,
  restDay: boolean,
): number {
  if (restDay) return 0;
  return schedule
    .filter((w) => w.weekday === weekday)
    .reduce((sum, w) => sum + tasksForWindow(w.start, w.end, tasksPerHour), 0);
}

/** quotaRef = max(1, ceil(weekly quota / 7)). */
export function quotaRef(schedule: ScheduleWindow[], tasksPerHour: number): number {
  const weekly = WEEKDAYS.reduce(
    (sum, d) => sum + quotaForDay(schedule, d, tasksPerHour, false),
    0,
  );
  return Math.max(1, Math.ceil(weekly / DAYS_PER_WEEK));
}

export type ScheduleError =
  | "INVALID_TIME"
  | "WINDOW_TOO_SHORT"
  | "WINDOW_CROSSES_MIDNIGHT"
  | "WINDOW_TOO_EARLY"
  | "WINDOWS_OVERLAP"
  | "OVERLAPS_PROTECTED"
  | "DAILY_CAP";

type Range = { start: number; end: number };

function range(start: LocalTime, end: LocalTime): Range {
  return { start: minutesOfDay(start), end: minutesOfDay(end) };
}

/** Half-open ranges overlap when each starts before the other ends. */
function overlaps(a: Range, b: Range): boolean {
  return a.start < b.end && b.start < a.end;
}

const START_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const MIDNIGHT_END = "24:00";

/** QUOTA-17: "HH:mm" in 00:00–23:59; an end time may also be "24:00" (QUOTA-16). */
export function isValidWindowTime(time: string, position: "start" | "end"): boolean {
  return START_TIME.test(time) || (position === "end" && time === MIDNIGHT_END);
}

function windowError(w: ScheduleWindow): ScheduleError | null {
  if (!isValidWindowTime(w.start, "start") || !isValidWindowTime(w.end, "end")) {
    return "INVALID_TIME";
  }
  const r = range(w.start, w.end);
  if (r.end <= r.start) return "WINDOW_CROSSES_MIDNIGHT";
  if (r.end - r.start < RULES.MIN_WINDOW_MIN) return "WINDOW_TOO_SHORT";
  if (r.start < minutesOfDay(RULES.EARLIEST_WINDOW_START)) return "WINDOW_TOO_EARLY";
  return null;
}

function dayError(windows: ScheduleWindow[], blocks: ProtectedBlock[]): ScheduleError | null {
  const ranges = windows.map((w) => range(w.start, w.end));
  for (let i = 0; i < ranges.length; i++) {
    for (let j = i + 1; j < ranges.length; j++) {
      const a = ranges[i];
      const b = ranges[j];
      if (a && b && overlaps(a, b)) return "WINDOWS_OVERLAP";
    }
  }
  const protectedRanges = blocks.map((b) => range(b.start, b.end));
  if (ranges.some((r) => protectedRanges.some((p) => overlaps(r, p)))) return "OVERLAPS_PROTECTED";
  const total = ranges.reduce((sum, r) => sum + (r.end - r.start), 0);
  if (total > RULES.MAX_COMMIT_HOURS_PER_DAY * MINUTES_PER_HOUR) return "DAILY_CAP";
  return null;
}

/** Validate a weekly schedule (rules-spec §2, FEAS-04, FEAS-05). */
export function validateSchedule(
  schedule: ScheduleWindow[],
  protectedBlocks: ProtectedBlock[],
): Result<true, ScheduleError> {
  for (const w of schedule) {
    const code = windowError(w);
    if (code) return err(code);
  }
  for (const d of WEEKDAYS) {
    const code = dayError(
      schedule.filter((w) => w.weekday === d),
      protectedBlocks.filter((b) => b.weekday === d),
    );
    if (code) return err(code);
  }
  return ok(true);
}
