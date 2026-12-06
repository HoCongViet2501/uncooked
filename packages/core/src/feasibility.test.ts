import { describe, expect, it } from "vitest";
import { checkFeasibility, committedHours } from "./feasibility";
import type { ScheduleWindow, Weekday } from "./types";

const weekdays2h: ScheduleWindow[] = ([1, 2, 3, 4, 5] as Weekday[]).map((weekday) => ({
  id: `w${weekday}`,
  weekday,
  start: "19:00",
  end: "21:00",
}));
const check = (
  minHours: number,
  maxHours: number,
  schedule = weekdays2h,
  deadline = "2027-01-31",
) =>
  checkFeasibility({
    estimate: { minHours, maxHours },
    schedule,
    protectedBlocks: [],
    from: "2027-01-04",
    deadline,
  });

describe("feasibility", () => {
  it("FEAS-07: Monday 2027-01-04 to 2027-01-31, weekdays 2h → ≈ 36.27 committed hours", () => {
    expect(committedHours(weekdays2h, "2027-01-04", "2027-01-31")).toBeCloseTo(
      40 - ((2 * 28) / 30) * 2,
      6,
    );
    expect(committedHours(weekdays2h, "2027-01-04", "2027-01-31")).toBeCloseTo(36.27, 2);
  });

  it("FEAS-01: committed hours below the minimum estimate is reject", () => {
    // 90 committed hours: weekdays 2h over a longer range.
    const r = check(100, 200, weekdays2h, "2027-03-21"); // 77 days, 55 weekdays → 110 − 10.27 = 99.7
    expect(r.ok && r.value).toMatchObject({ verdict: "reject", reason: "INSUFFICIENT_HOURS" });
  });

  it("FEAS-02: between the minimum and the midpoint is ok_with_warning", () => {
    const r = check(30, 50); // committed ≈ 36.27, midpoint 40
    expect(r.ok && r.value).toMatchObject({ verdict: "ok_with_warning", reason: null });
  });

  it("FEAS-03: from the midpoint up is ok (the midpoint itself included)", () => {
    const committed = committedHours(weekdays2h, "2027-01-04", "2027-01-31");
    expect(check(20, 40).ok && check(20, 40)).toMatchObject({ value: { verdict: "ok" } });
    const atMid = check(committed - 10, committed + 10);
    expect(atMid.ok && atMid.value.verdict).toBe("ok");
  });

  it("FEAS-06: an invalid estimate is an AI error", () => {
    for (const [min, max] of [
      [200, 100],
      [-1, 10],
      [Number.NaN, 10],
      [1, Number.POSITIVE_INFINITY],
    ]) {
      expect(check(min ?? 0, max ?? 0)).toEqual({ ok: false, code: "INVALID_ESTIMATE" });
    }
  });

  it("FEAS-04: a day over 8 hours is a reject with DAILY_CAP", () => {
    const long: ScheduleWindow[] = [{ id: "x", weekday: 1, start: "08:00", end: "16:30" }];
    expect(check(1, 2, long)).toMatchObject({
      ok: true,
      value: { verdict: "reject", reason: "DAILY_CAP" },
    });
  });

  it("FEAS-05: a window over protected hours is a reject with OVERLAPS_PROTECTED", () => {
    const r = checkFeasibility({
      estimate: { minHours: 1, maxHours: 2 },
      schedule: weekdays2h,
      protectedBlocks: [{ weekday: 1, start: "20:00", end: "22:00" }],
      from: "2027-01-04",
      deadline: "2027-01-31",
    });
    expect(r).toMatchObject({
      ok: true,
      value: { verdict: "reject", reason: "OVERLAPS_PROTECTED" },
    });
  });

  it("a deadline before the start or a schedule without windows commits 0 hours", () => {
    expect(committedHours(weekdays2h, "2027-01-31", "2027-01-04")).toBe(0);
    expect(committedHours([], "2027-01-04", "2027-01-31")).toBe(0);
  });
});
