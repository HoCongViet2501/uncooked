import { RULES } from "@repo/config";
import { quotaRef, tasksForWindow } from "./quota";
import { err, type Output, ok, type Result } from "./result";
import {
  addMillis,
  isBefore,
  localMidnight,
  localTimeToInstant,
  minutesOfDay,
  settlementInstant,
  weekdayOf,
} from "./time";
import type {
  CoreEvent,
  DayPlanState,
  DaySnapshot,
  Instant,
  LocalDate,
  ScheduleWindow,
  SnapshotWindow,
} from "./types";

const MS_PER_MINUTE = 60_000;

export type SnapshotInput = {
  date: LocalDate;
  tz: string;
  schedule: ScheduleWindow[];
  tasksPerHour: number;
  restDay: boolean;
  /** Day start; defaults to local midnight. Later after a timezone change (TZ rules). */
  startsAt?: Instant;
};

/** PLAN-02: freeze tz, windows, quota and quotaRef for a day. */
export function buildDaySnapshot(input: SnapshotInput): DaySnapshot {
  const { date, tz, schedule, tasksPerHour, restDay } = input;
  const startsAt = input.startsAt ?? localMidnight(date, tz);
  const weekday = weekdayOf(date);
  const windows: SnapshotWindow[] = restDay
    ? []
    : schedule
        .filter((w) => w.weekday === weekday)
        .sort((a, b) => minutesOfDay(a.start) - minutesOfDay(b.start))
        .map((w) => ({
          id: w.id,
          start: w.start,
          end: w.end,
          startsAt: localTimeToInstant(date, w.start, tz),
          endsAt: localTimeToInstant(date, w.end, tz),
          tasks: tasksForWindow(w.start, w.end, tasksPerHour),
        }))
        .filter((w) => !isBefore(w.startsAt, startsAt));
  return {
    date,
    tz,
    startsAt,
    endsAt: settlementInstant(date, tz),
    windows,
    quota: windows.reduce((sum, w) => sum + w.tasks, 0),
    quotaRef: quotaRef(schedule, tasksPerHour),
  };
}

export function newDayPlan(snapshot: DaySnapshot, planAfterAt: Instant | null): DayPlanState {
  return {
    ...snapshot,
    planAfter: planAfterAt,
    plannedAt: null,
    settledAt: null,
    quotaMet: null,
    streakAfter: null,
  };
}

function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

/** When to call the LLM: settledAt + a stable offset in [0, PLAN_SPREAD_MIN) minutes. */
export function planAfter(userId: string, settledAt: Instant): Instant {
  return addMillis(settledAt, fnv1a(userId) % (RULES.PLAN_SPREAD_MIN * MS_PER_MINUTE));
}

/** PLAN-01: a day is planned only after the previous day is settled. */
export function completePlan(
  next: DayPlanState,
  current: DayPlanState,
  now: Instant,
): Result<Output<DayPlanState>, "PREVIOUS_DAY_NOT_SETTLED" | "ALREADY_PLANNED"> {
  if (current.settledAt === null) return err("PREVIOUS_DAY_NOT_SETTLED");
  if (next.plannedAt !== null) return err("ALREADY_PLANNED");
  return ok({
    state: { ...next, plannedAt: now },
    events: [{ type: "DAY_PLANNED", date: next.date, quota: next.quota }],
  });
}

/** PLAN-04: the first window has started and the day still has no plan. */
export function checkPlanMissing(next: DayPlanState, now: Instant): CoreEvent[] {
  const first = next.windows[0];
  if (next.plannedAt !== null || first === undefined || isBefore(now, first.startsAt)) return [];
  return [{ type: "PLAN_MISSING", date: next.date }];
}
