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
import type { ScheduleRange, ScheduleView } from "../lib/api";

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
  code: ScheduleError | "SCHEDULE_EMPTY" | "ROW_WITHOUT_DAY";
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
  if ([...windowRows, ...blockRows].some((row) => row.days.length === 0))
    return { hours: 0, tasks: 0, problem: { code: "ROW_WITHOUT_DAY", weekday: null } };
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

export type ScheduleForm = {
  windows: Row[];
  blocks: Row[];
  /** The schedule on the server, in the form that `scheduleKey` compares. */
  saved: string;
  /** The rows as they were loaded, to see whether the user touched them. */
  loaded: string;
};

/** Equal for the same hours, whatever the row order, the grouping or the split at midnight. */
function scheduleKey(windows: ScheduleRange[], blocks: ScheduleRange[]): string {
  const canonical = (ranges: ScheduleRange[]) => {
    const split = splitOvernight(ranges as (ProtectedBlock & ScheduleRange)[]);
    const all: ScheduleRange[] = split.ok ? split.value : ranges;
    return [
      ...new Set(all.map((r) => JSON.stringify([r.weekday, r.start, r.end, r.label]))),
    ].sort();
  };
  return JSON.stringify([canonical(windows), canonical(blocks)]);
}

const rowsKey = (windows: Row[], blocks: Row[]) => JSON.stringify([windows, blocks]);

function savedForm(view: ScheduleView): ScheduleForm {
  const ranges = view.windows.map((w) => ({ ...w, label: null }));
  const [windows, blocks] = [toRows(ranges), toRows(view.protectedBlocks)];
  return {
    windows,
    blocks,
    saved: scheduleKey(ranges, view.protectedBlocks),
    loaded: rowsKey(windows, blocks),
  };
}

export const NEW_WINDOW: Row = { days: [], start: "20:00", end: "22:00", label: "" };

/** The form when the page opens; without a schedule yet, a window to fill in and nightly sleep. */
export function loadForm(view: ScheduleView, sleepLabel: string): ScheduleForm {
  const form = savedForm(view);
  if (view.windows.length > 0) return form;
  const windows = [NEW_WINDOW];
  const blocks = [{ days: WEEKDAYS, start: "23:00", end: "06:00", label: sleepLabel }];
  return { ...form, windows, blocks, loaded: rowsKey(windows, blocks) };
}

export const isChanged = (form: ScheduleForm): boolean =>
  scheduleKey(toRanges(form.windows), toRanges(form.blocks)) !== form.saved;

/** Follows the server: after a save here the rows stay, a save elsewhere never drops edits here. */
export function syncForm(form: ScheduleForm, view: ScheduleView): ScheduleForm {
  const server = savedForm(view);
  if (server.saved === form.saved) return form;
  const rows = rowsKey(form.windows, form.blocks);
  if (!isChanged({ ...form, saved: server.saved }))
    return { ...form, saved: server.saved, loaded: rows };
  return rows === form.loaded ? server : { ...form, saved: server.saved, loaded: server.loaded };
}
