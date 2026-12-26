import { RULES } from "@repo/config";
import { effectiveTerms } from "./contract";
import { fnv1a } from "./hash";
import { quotaRef, tasksForWindow } from "./quota";
import { isRestDay } from "./rest";
import { err, type Output, ok, type Result } from "./result";
import { type SettleInput, settleDay } from "./settle";
import {
  addDays,
  addMillis,
  isBefore,
  localDate,
  localMidnight,
  localTimeToInstant,
  minutesOfDay,
  settlementInstant,
  weekdayOf,
} from "./time";
import { timezoneAt } from "./timezone";
import type {
  ContractChange,
  ContractTerms,
  CoreEvent,
  DayPlanState,
  DaySnapshot,
  Instant,
  LocalDate,
  RestDay,
  ScheduleWindow,
  SettleState,
  SnapshotWindow,
  TimezoneChange,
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

/** When to call the LLM: settledAt + a stable offset in [0, PLAN_SPREAD_MIN) minutes. */
export function planAfter(userId: string, settledAt: Instant): Instant {
  return addMillis(settledAt, fnv1a(userId) % (RULES.PLAN_SPREAD_MIN * MS_PER_MINUTE));
}

/**
 * PLAN-01: a day is planned only after the previous day is settled. `current = null` means
 * `next` is the first day of the contract (rules-spec §3).
 */
export function completePlan(
  next: DayPlanState,
  current: DayPlanState | null,
  now: Instant,
): Result<Output<DayPlanState>, "PREVIOUS_DAY_NOT_SETTLED" | "WRONG_DAY" | "ALREADY_PLANNED"> {
  if (current !== null) {
    if (current.settledAt === null) return err("PREVIOUS_DAY_NOT_SETTLED");
    if (next.date !== addDays(current.date, 1)) return err("WRONG_DAY");
  }
  if (next.plannedAt !== null) return err("ALREADY_PLANNED");
  return ok({
    state: { ...next, plannedAt: now },
    events: [{ type: "DAY_PLANNED", date: next.date, quota: next.quota }],
  });
}

/** PLAN-04: the first window has started and the day still has no plan. A due signal keyed by date. */
export function checkPlanMissing(next: DayPlanState, now: Instant): CoreEvent[] {
  const first = next.windows[0];
  if (next.plannedAt !== null || first === undefined || isBefore(now, first.startsAt)) return [];
  return [{ type: "PLAN_MISSING", date: next.date, key: next.date }];
}

/** Raw contract history; core derives the effective contract, zone and rest days from it. */
export type ContractSetup = {
  userId: string;
  terms: { base: ContractTerms; changes: ContractChange[] };
  timezone: { base: string; changes: TimezoneChange[] };
  restDays: RestDay[];
};

export type RolloverInput = ContractSetup & {
  /** settle.day is day D. */
  settle: SettleInput;
  next: DayPlanState | null;
};

/**
 * Snapshot of `date` (PLAN-02): zone in force at `dayStart`, contract in force at `now`. The day
 * starts at max(dayStart, local 00:00) and never after its own end (TZ rules, rules-spec §16).
 */
function snapshotFor(
  setup: ContractSetup,
  date: LocalDate,
  dayStart: Instant,
  now: Instant,
): DaySnapshot {
  const tz = timezoneAt(setup.timezone.base, setup.timezone.changes, dayStart);
  const terms = effectiveTerms(setup.terms.base, setup.terms.changes, now);
  const midnight = localMidnight(date, tz);
  const endsAt = settlementInstant(date, tz);
  const start = isBefore(midnight, dayStart) ? dayStart : midnight;
  return buildDaySnapshot({
    date,
    tz,
    schedule: terms.schedule,
    tasksPerHour: terms.tasksPerHour,
    restDay: isRestDay(setup.restDays, date),
    startsAt: isBefore(endsAt, start) ? endsAt : start,
  });
}

/**
 * The given days plus those up to `now`. Rollover creates a day only when the one before is settled,
 * so for some minutes after midnight there is no snapshot of the current day yet.
 */
export function coverNow(setup: ContractSetup, days: DaySnapshot[], now: Instant): DaySnapshot[] {
  const last = days.reduce<DaySnapshot | null>(
    (a, d) => (a === null || a.date < d.date ? d : a),
    null,
  );
  if (last === null || isBefore(now, last.endsAt)) return days;
  const next = snapshotFor(setup, addDays(last.date, 1), last.endsAt, now);
  return coverNow(setup, [...days, next], now);
}

/** Q1 (rules-spec §3): the first day is the day after signing, planned right away. */
export function startContract(setup: ContractSetup, signedAt: Instant): DayPlanState {
  const tz = timezoneAt(setup.timezone.base, setup.timezone.changes, signedAt);
  const date = addDays(localDate(signedAt, tz), 1);
  return newDayPlan(snapshotFor(setup, date, signedAt, signedAt), signedAt);
}

export type RolloverState = {
  settle: SettleState;
  next: DayPlanState | null;
  needsPlanning: boolean;
};

/**
 * One idempotent rollover step (PLAN-01, PLAN-02): settle D when possible, then create the D+1
 * snapshot with its plan_after. `needsPlanning` tells the API to call the planner.
 */
export function rolloverStep(input: RolloverInput, now: Instant): Output<RolloverState> {
  let settle: SettleState = input.settle;
  const events: CoreEvent[] = [];
  if (settle.day.settledAt === null) {
    // PLAN-12: a day that never got a plan costs the user nothing.
    const { day } = input.settle;
    const due = day.plannedAt === null ? { ...day, quota: 0 } : day;
    const result = settleDay({ ...input.settle, day: due }, now);
    if (!result.ok)
      return { state: { settle: input.settle, next: input.next, needsPlanning: false }, events };
    settle = result.value.state;
    events.push(...result.value.events);
  }

  let next = input.next;
  const settledAt = settle.day.settledAt;
  if (next === null && settledAt !== null) {
    const snapshot = snapshotFor(input, addDays(settle.day.date, 1), settle.day.endsAt, now);
    next = newDayPlan(snapshot, planAfter(input.userId, settledAt));
  }
  const needsPlanning =
    next !== null &&
    next.plannedAt === null &&
    next.planAfter !== null &&
    !isBefore(now, next.planAfter);
  return { state: { settle, next, needsPlanning }, events };
}
