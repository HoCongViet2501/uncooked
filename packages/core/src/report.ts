import { REPORT } from "@repo/config";
import { remainingEstimate, type WorkedDay } from "./feasibility";
import { addDays, daysBetween, weekNumber } from "./time";
import type { LocalDate } from "./types";

const WEEK = 7;

export type WeekInput = {
  /** The day that ended the week; it is settled. */
  sunday: LocalDate;
  /** Of the contract. */
  firstDay: LocalDate;
  /** Every settled day of the contract that had a plan, up to `sunday`. */
  worked: (WorkedDay & { date: LocalDate })[];
  debts: number;
  violations: number;
  leisureMin: number;
  /** Of all tasks of this contract: how many, and their minutes together. */
  timeboxes: { count: number; minutes: number };
  /** Hours for the whole goal (ONB-12). */
  estimate: { minHours: number; maxHours: number } | null;
  /** In force now. */
  deadline: LocalDate;
};
/** No date: not reachable at this speed (REP-06). `lateDays` is negative if it is early. */
export type Forecast = { date: LocalDate | null; lateDays: number | null };
export type WeekReport = {
  /** ISO week number. */
  week: number;
  from: LocalDate;
  to: LocalDate;
  assigned: number;
  passed: number;
  percent: number | null;
  debts: number;
  violations: number;
  leisureMin: number;
  leisureTasks: number | null;
  /** Null without an estimate. */
  forecast: Forecast | null;
};

/** Sums of thirds and the like miss whole numbers by a hair. */
const tidy = (n: number) => Number(n.toFixed(6));
const passedOf = (d: WorkedDay) => Math.min(d.passed, d.quota);

/** REP-04 to REP-06. */
function forecast({ sunday, firstDay, worked, estimate, deadline }: WeekInput): Forecast | null {
  if (estimate === null) return null;
  const middle = (estimate.minHours + estimate.maxHours) / 2;
  const left = remainingEstimate({ minHours: middle, maxHours: middle }, worked).minHours;
  const recent = worked.filter((d) => d.date > addDays(sunday, -REPORT.SPEED_DAYS));
  const hours = recent.reduce((sum, d) => sum + (d.hours * passedOf(d)) / Math.max(1, d.quota), 0);
  const ran = daysBetween(firstDay, sunday) + 1;
  const perDay = hours / Math.min(REPORT.SPEED_DAYS, Math.max(WEEK, ran));
  const days = tidy(left) === 0 ? 0 : Math.ceil(tidy(left / perDay));
  if (!(days <= REPORT.FORECAST_MAX_DAYS)) return { date: null, lateDays: null };
  const date = addDays(sunday, days);
  return { date, lateDays: daysBetween(deadline, date) };
}

/** Rules-spec §27: last week in numbers, and where it leads. */
export function weeklyReport(input: WeekInput): WeekReport {
  const { sunday, worked, debts, violations, leisureMin, timeboxes } = input;
  const from = addDays(sunday, 1 - WEEK);
  const week = worked.filter((d) => d.date >= from && d.date <= sunday);
  const assigned = week.reduce((sum, d) => sum + d.quota, 0);
  const passed = week.reduce((sum, d) => sum + passedOf(d), 0);
  return {
    week: weekNumber(sunday),
    from,
    to: sunday,
    assigned,
    passed,
    percent: assigned === 0 ? null : Math.floor((passed * 100) / assigned),
    debts,
    violations,
    leisureMin,
    leisureTasks:
      timeboxes.count === 0
        ? null
        : // Multiplied first: an average that is not a whole number would lose the last task.
          Math.floor((leisureMin * timeboxes.count) / timeboxes.minutes),
    forecast: forecast(input),
  };
}
