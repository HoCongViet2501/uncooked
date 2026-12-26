import {
  type LocalTime,
  nominalMinutes,
  type ProtectedBlock,
  quotaForDay,
  type ScheduleError,
  type ScheduleWindow,
  splitOvernight,
  validateSchedule,
  type Weekday,
} from "@repo/core";
import type { ScheduleRange } from "../lib/api";

export const WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

/** One line of the form: the same hours on several days. Times come from <input type="time">. */
export type Row = { days: Weekday[]; start: string; end: string; label: string };

const nextDay = (d: number) => (d % 7) + 1;

/** One range per day. A time input has no 24:00, so 00:00 as an end means midnight. */
export function toRanges(rows: Row[]): ScheduleRange[] {
  return rows.flatMap(({ days, start, end, label }) =>
    WEEKDAYS.filter((d) => days.includes(d)).map((weekday) => ({
      weekday,
      start,
      end: end === "00:00" ? "24:00" : end,
      label: label.trim() === "" ? null : label.trim(),
    })),
  );
}

/** Saved ranges as rows; hours that core split at midnight (ONB-11) become one row again. */
export function toRows(ranges: ScheduleRange[]): Row[] {
  const rest = [...ranges];
  const joined = ranges.flatMap((evening) => {
    if (evening.end !== "24:00") return [];
    const morning = rest.find(
      (r) =>
        r.weekday === nextDay(evening.weekday) &&
        r.start === "00:00" &&
        r.label === evening.label &&
        r.end < evening.start,
    );
    if (morning === undefined) return [];
    rest.splice(rest.indexOf(morning), 1);
    rest.splice(rest.indexOf(evening), 1);
    return { ...evening, end: morning.end };
  });
  const rows = new Map<string, Row>();
  const byTime = [...rest, ...joined].sort(
    (a, b) => a.start.localeCompare(b.start) || a.weekday - b.weekday,
  );
  for (const { weekday, start, end, label } of byTime) {
    const key = JSON.stringify([start, end, label]);
    const row = rows.get(key) ?? {
      days: [],
      start,
      end: end === "24:00" ? "00:00" : end,
      label: label ?? "",
    };
    row.days.push(weekday as Weekday);
    rows.set(key, row);
  }
  return [...rows.values()];
}

export type ScheduleProblem = {
  code: ScheduleError | "SCHEDULE_EMPTY";
  weekday: Weekday | null;
};

/** Totals and the first broken rule while the user edits; core decides, the API checks again. */
export function previewSchedule(
  windowRows: Row[],
  blockRows: Row[],
  tasksPerHour: number,
): { hours: number; tasks: number; problem: ScheduleProblem | null } {
  const windows = toRanges(windowRows).map((r, i) => ({ ...r, id: String(i) }) as ScheduleWindow);
  if (windows.length === 0)
    return { hours: 0, tasks: 0, problem: { code: "SCHEDULE_EMPTY", weekday: null } };
  const blocks: ProtectedBlock[] = [];
  let problem: ScheduleProblem | null = null;
  for (const range of toRanges(blockRows) as ProtectedBlock[]) {
    const split = splitOvernight([range]);
    if (split.ok) blocks.push(...split.value);
    else problem ??= { code: split.code, weekday: range.weekday };
  }
  for (const weekday of WEEKDAYS) {
    if (problem !== null) break;
    const onDay = <T extends { weekday: Weekday }>(all: T[]) =>
      all.filter((r) => r.weekday === weekday);
    const valid = validateSchedule(onDay(windows), onDay(blocks));
    if (!valid.ok) problem = { code: valid.code, weekday };
  }
  if (problem !== null) return { hours: 0, tasks: 0, problem };
  const minutes = windows.reduce(
    (sum, w) => sum + nominalMinutes(w.start as LocalTime, w.end as LocalTime),
    0,
  );
  const tasks = WEEKDAYS.reduce((sum, d) => sum + quotaForDay(windows, d, tasksPerHour, false), 0);
  return { hours: minutes / 60, tasks, problem: null };
}
