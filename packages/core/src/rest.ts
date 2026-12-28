import { RULES } from "@repo/config";
import { err, type Output, ok, type Result } from "./result";
import { closeSessions } from "./session";
import { addDays, addHours, inHalfOpen, isBefore, localDate, localMidnight } from "./time";
import type {
  DayPlanState,
  DaySnapshot,
  DisciplineRecord,
  Instant,
  LocalDate,
  RestDay,
  Session,
  Task,
} from "./types";

const month = (date: LocalDate): string => date.slice(0, 7);

function approvedOn(restDays: RestDay[], date: LocalDate): boolean {
  return restDays.some((r) => r.status === "approved" && r.date === date);
}

/** REST-03/06/10: approved days of a kind in the month of `date`. */
function usedInMonth(restDays: RestDay[], kind: RestDay["kind"], date: LocalDate): number {
  return restDays.filter(
    (r) => r.status === "approved" && r.kind === kind && month(r.date) === month(date),
  ).length;
}

/** Whether `date` is an approved rest or sick day (quota 0, PLAN-05). */
export function isRestDay(restDays: RestDay[], date: LocalDate): boolean {
  return approvedOn(restDays, date);
}

export type RestInput = { restDays: RestDay[]; tz: string };

/** REST-01..04, 09 to 11: a planned rest day needs REST_NOTICE_H hours before its local 00:00. */
export function requestRestDay(
  input: RestInput,
  date: LocalDate,
  now: Instant,
): Result<
  Output<RestDay[]>,
  "RETROACTIVE" | "TOO_FAR" | "ALREADY_REQUESTED" | "NOTICE_TOO_SHORT" | "MONTHLY_LIMIT"
> {
  if (date < localDate(now, input.tz)) return err("RETROACTIVE");
  if (date > addDays(localDate(now, input.tz), RULES.REST_HORIZON_DAYS)) return err("TOO_FAR");
  if (approvedOn(input.restDays, date)) return err("ALREADY_REQUESTED");
  if (isBefore(localMidnight(date, input.tz), addHours(now, RULES.REST_NOTICE_H)))
    return err("NOTICE_TOO_SHORT");
  if (usedInMonth(input.restDays, "planned", date) >= RULES.REST_DAYS_PER_MONTH)
    return err("MONTHLY_LIMIT");
  return ok({
    state: [...input.restDays, { date, kind: "planned", status: "approved", requestedAt: now }],
    events: [{ type: "REST_DAY_APPROVED", date, kind: "planned" }],
  });
}

export type SickDayState = {
  restDays: RestDay[];
  /** The day containing `now` (rules-spec §12: sick days are for today only). */
  today: DayPlanState;
  tasks: Task[];
  discipline: DisciplineRecord[];
  sessions: Session[];
};

const UNFINISHED: Task["status"][] = ["scheduled", "active", "submitted"];

/**
 * REST-05/06: approved at once. Today's unfinished regular tasks are cancelled (not debt), today's
 * quota drops to 0 and its windows are cleared (PLAN-03 exception), and the day is recorded.
 */
export function requestSickDay(
  state: SickDayState,
  now: Instant,
): Result<Output<SickDayState>, "NOT_TODAY" | "ALREADY_REQUESTED" | "MONTHLY_LIMIT"> {
  const { date } = state.today;
  if (!inHalfOpen(now, state.today.startsAt, state.today.endsAt)) return err("NOT_TODAY");
  if (approvedOn(state.restDays, date)) return err("ALREADY_REQUESTED");
  if (usedInMonth(state.restDays, "sick", date) >= RULES.SICK_DAYS_PER_MONTH)
    return err("MONTHLY_LIMIT");
  const cancelled = new Set<string>();
  const tasks = state.tasks.map((t) => {
    if (t.date !== date || t.isDebt || !UNFINISHED.includes(t.status)) return t;
    if (t.id !== undefined) cancelled.add(t.id);
    return { ...t, status: "cancelled" as const, cancelReason: "sick" as const };
  });
  return ok({
    state: {
      restDays: [...state.restDays, { date, kind: "sick", status: "approved", requestedAt: now }],
      today: { ...state.today, quota: 0, windows: [] },
      tasks,
      discipline: [...state.discipline, { kind: "sick_day", at: now }],
      sessions: closeSessions(state.sessions, cancelled, now),
    },
    events: [{ type: "REST_DAY_APPROVED", date, kind: "sick" }],
  });
}

/**
 * REST-08: a planned rest day that has not started can be cancelled; its monthly slot is freed.
 * Not once the day has its plan: after a move west that is before the midnight of the new zone.
 */
export function cancelRestDay(
  input: RestInput & { days: Pick<DaySnapshot, "date">[] },
  restDayId: string,
  now: Instant,
): Result<Output<RestDay[]>, "NOT_FOUND" | "NOT_CANCELLABLE"> {
  const day = input.restDays.find((r) => r.id === restDayId && r.status === "approved");
  if (day === undefined) return err("NOT_FOUND");
  const begun = input.days.some((d) => d.date === day.date);
  if (day.kind !== "planned" || begun || !isBefore(now, localMidnight(day.date, input.tz)))
    return err("NOT_CANCELLABLE");
  return ok({
    state: input.restDays.map((r) => (r === day ? { ...r, status: "cancelled" as const } : r)),
    events: [],
  });
}
