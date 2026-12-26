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
  /** Average length of the tasks of this contract; null without any. */
  avgTimeboxMin: number | null;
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
  // Rounded first: 93 / 0.5 may come out a hair above 186.
  const days = left === 0 ? 0 : Math.ceil(Number((left / perDay).toFixed(6)));
  if (!(days <= REPORT.FORECAST_MAX_DAYS)) return { date: null, lateDays: null };
  const date = addDays(sunday, days);
  return { date, lateDays: daysBetween(deadline, date) };
}

/** Rules-spec §27: last week in numbers, and where it leads. */
export function weeklyReport(input: WeekInput): WeekReport {
  const { sunday, worked, debts, violations, leisureMin, avgTimeboxMin } = input;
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
    leisureTasks: avgTimeboxMin === null ? null : Math.floor(leisureMin / avgTimeboxMin),
    forecast: forecast(input),
  };
}
