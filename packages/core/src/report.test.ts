import { REPORT } from "@repo/config";
import { describe, expect, it } from "vitest";
import { type WeekInput, weeklyReport } from "./report";
import { addDays } from "./time";

/** Sunday of ISO week 49. */
const SUNDAY = "2026-12-06";
const day = (offset: number, quota: number, passed: number, hours = 2) => ({
  date: addDays(SUNDAY, offset),
  hours,
  quota,
  passed,
});
const input = (over: Partial<WeekInput> = {}): WeekInput => ({
  sunday: SUNDAY,
  firstDay: "2026-10-01",
  worked: [],
  debts: 0,
  violations: 0,
  leisureMin: 0,
  timeboxes: { count: 0, minutes: 0 },
  estimate: null,
  deadline: "2027-03-31",
  ...over,
});

describe("weekly report", () => {
  it("REP-02: what was assigned and passed from Monday to Sunday, debts, violations", () => {
    const worked = [day(-7, 5, 5), day(-6, 4, 3), day(-3, 5, 1), day(0, 5, 5)];
    expect(weeklyReport(input({ worked, debts: 2, violations: 11 }))).toEqual({
      week: 49,
      from: "2026-11-30",
      to: SUNDAY,
      assigned: 14,
      passed: 9,
      percent: 64,
      debts: 2,
      violations: 11,
      leisureMin: 0,
      leisureTasks: null,
      forecast: null,
    });
  });

  it("REP-02: never more passed than assigned, day by day", () => {
    const report = weeklyReport(input({ worked: [day(-1, 1, 3), day(0, 2, 0)] }));
    expect([report.passed, report.assigned, report.percent]).toEqual([1, 3, 33]);
    // 66.7 is not 67 yet.
    expect(weeklyReport(input({ worked: [day(0, 3, 2)] })).percent).toBe(66);
  });

  it("REP-02: a week without tasks has no percentage", () => {
    expect(weeklyReport(input())).toMatchObject({ assigned: 0, passed: 0, percent: null });
  });

  it("REP-02: the week of a year's end", () => {
    expect(weeklyReport(input({ sunday: "2027-01-03" }))).toMatchObject({
      week: 53,
      from: "2026-12-28",
    });
  });

  it("REP-03: leisure minutes as tasks of average length, whole ones", () => {
    const tasks = (leisureMin: number, count: number, minutes: number) =>
      weeklyReport(input({ leisureMin, timeboxes: { count, minutes } })).leisureTasks;
    expect(tasks(400, 2, 60)).toBe(13);
    expect(tasks(29, 1, 30)).toBe(0);
    // Three tasks of 65 minutes together are exactly 65 minutes, whatever their average rounds to.
    expect(tasks(65, 3, 65)).toBe(3);
    expect(tasks(400, 0, 0)).toBeNull();
  });
});

describe("forecast", () => {
  const estimate = { minHours: 80, maxHours: 120 };
  const forecast = (over: Partial<WeekInput>) =>
    weeklyReport(input({ estimate, ...over })).forecast;

  it("REP-04, REP-05: hours worked in 14 days against the middle of what is left", () => {
    // 2 h fully done and 2 h half done: 3 h in 14 days, 97 h left.
    const worked = [day(-10, 2, 2), day(0, 2, 1)];
    const days = Math.ceil(97 / (3 / 14));
    const date = addDays(SUNDAY, days);
    expect(forecast({ worked })).toEqual({ date, lateDays: days - 115 });
    expect(forecast({ worked, deadline: date })).toEqual({ date, lateDays: 0 });
    expect(forecast({ worked, deadline: addDays(date, 10) })?.lateDays).toBe(-10);
  });

  it("REP-04: older days lower what is left, but say nothing about the speed", () => {
    const recent = day(-13, 1, 1, 7);
    const old = day(-14, 1, 1, 30);
    // 0.5 h a day.
    expect(forecast({ worked: [recent] })?.date).toBe(addDays(SUNDAY, 93 * 2));
    expect(forecast({ worked: [old, recent] })?.date).toBe(addDays(SUNDAY, 63 * 2));
    expect(forecast({ worked: [old] })).toEqual({ date: null, lateDays: null });
  });

  it("REP-04: a young contract is measured by the days it ran, at least 7", () => {
    const worked = [day(0, 1, 1, 5)];
    const date = (firstDay: string) => forecast({ worked, firstDay })?.date;
    expect(date(addDays(SUNDAY, -9))).toBe(addDays(SUNDAY, 95 * 2));
    expect(date(addDays(SUNDAY, -1))).toBe(addDays(SUNDAY, Math.ceil(95 / (5 / 7))));
  });

  it("REP-05: the estimate is used up: the goal is due that Sunday", () => {
    const reached = { date: SUNDAY, lateDays: -115 };
    expect(forecast({ worked: [day(0, 1, 1, 100)] })).toEqual(reached);
    // Six thirds of an hour are two hours, although they do not add up to exactly 2.
    const thirds = [-20, -19, -18, -17, -16, -15].map((d) => day(d, 3, 1, 1));
    expect(forecast({ worked: thirds, estimate: { minHours: 2, maxHours: 2 } })).toEqual(reached);
    // Also when nothing was done lately.
    expect(forecast({ worked: [day(-20, 1, 1, 100)] })).toEqual(reached);
  });

  it("REP-06: without an estimate no forecast; without speed or too far away no date", () => {
    expect(forecast({ estimate: null, worked: [day(0, 1, 1)] })).toBeNull();
    expect(forecast({})).toEqual({ date: null, lateDays: null });
    expect(forecast({ worked: [day(0, 2, 0)] })).toEqual({ date: null, lateDays: null });
    const hours = (days: number) => ({ minHours: days / 14 + 1, maxHours: days / 14 + 1 });
    const slow = [day(0, 1, 1, 1)];
    const { FORECAST_MAX_DAYS } = REPORT;
    expect(forecast({ worked: slow, estimate: hours(FORECAST_MAX_DAYS) })?.date).toBe(
      addDays(SUNDAY, FORECAST_MAX_DAYS),
    );
    expect(forecast({ worked: slow, estimate: hours(FORECAST_MAX_DAYS + 1) })?.date).toBeNull();
  });
});
