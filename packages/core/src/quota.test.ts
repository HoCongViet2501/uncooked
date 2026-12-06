import type { LocalTime } from "@repo/config";
import { describe, expect, it } from "vitest";
import { quotaForDay, quotaRef, tasksForWindow, validateSchedule } from "./quota";
import { localTimeToInstant, toMillis } from "./time";
import type { ProtectedBlock, ScheduleWindow, Weekday } from "./types";

const NY = "America/New_York";
const VN = "Asia/Ho_Chi_Minh";

let seq = 0;
function w(weekday: Weekday, start: LocalTime, end: LocalTime): ScheduleWindow {
  seq += 1;
  return { id: `w${seq}`, weekday, start, end };
}

function realMinutes(date: string, start: LocalTime, end: LocalTime, tz: string): number {
  return (
    (toMillis(localTimeToInstant(date, end, tz)) - toMillis(localTimeToInstant(date, start, tz))) /
    60_000
  );
}

describe("quota", () => {
  it("QUOTA-01: 20:00–21:00 at 2 tasks/hour gives 2 tasks", () => {
    expect(tasksForWindow("20:00", "21:00", 2)).toBe(2);
  });

  it("QUOTA-01: same quota for a Vietnam weekday schedule", () => {
    expect(quotaForDay([w(1, "20:00", "21:00")], 1, 2, false)).toBe(2);
  });

  it("QUOTA-02: 45 minutes at 2 tasks/hour gives floor(1.5) = 1", () => {
    expect(tasksForWindow("20:00", "20:45", 2)).toBe(1);
  });

  it("QUOTA-04: 30 minutes at 1 task/hour gives at least 1", () => {
    expect(tasksForWindow("20:00", "20:30", 1)).toBe(1);
  });

  it("QUOTA-05: 1h and 2h windows at 2 tasks/hour give 6", () => {
    expect(quotaForDay([w(2, "08:00", "09:00"), w(2, "19:00", "21:00")], 2, 2, false)).toBe(6);
  });

  it("QUOTA-06: a Saturday without windows has quota 0", () => {
    expect(quotaForDay([w(1, "20:00", "21:00")], 6, 2, false)).toBe(0);
  });

  it("QUOTA-07: an approved rest day has quota 0", () => {
    expect(quotaForDay([w(3, "20:00", "21:00")], 3, 2, true)).toBe(0);
  });

  it("QUOTA-08: weekly [2,2,2,2,2,0,4] gives quotaRef 2", () => {
    const schedule = [1, 2, 3, 4, 5].map((d) => w(d as Weekday, "20:00", "21:00"));
    schedule.push(w(7, "09:00", "11:00"));
    expect(quotaRef(schedule, 2)).toBe(2);
  });

  it("QUOTA-09: weekly [0,0,0,0,0,0,1] gives quotaRef 1", () => {
    expect(quotaRef([w(7, "20:00", "20:30")], 1)).toBe(1);
  });

  it("QUOTA-14: New York DST end day, 01:00–02:00 keeps nominal quota 2 though it lasts 2 real hours", () => {
    const schedule = [w(7, "01:00", "02:00")]; // 2026-11-01 is a Sunday
    expect(quotaForDay(schedule, 7, 2, false)).toBe(2);
    expect(realMinutes("2026-11-01", "01:00", "02:00", NY)).toBe(120);
  });

  it("QUOTA-15: New York DST start day, 02:00–03:00 keeps quota 2 and has zero real length", () => {
    const schedule = [w(7, "02:00", "03:00")]; // 2026-03-08 is a Sunday
    expect(quotaForDay(schedule, 7, 2, false)).toBe(2);
    expect(realMinutes("2026-03-08", "02:00", "03:00", NY)).toBe(0);
    expect(realMinutes("2026-03-08", "02:00", "03:00", VN)).toBe(60);
  });
});

describe("validateSchedule", () => {
  it("QUOTA-03: 20:00–20:20 is too short", () => {
    expect(validateSchedule([w(1, "20:00", "20:20")], [])).toEqual({
      ok: false,
      code: "WINDOW_TOO_SHORT",
    });
  });

  it("QUOTA-10: 23:30–00:30 crosses midnight", () => {
    expect(validateSchedule([w(1, "23:30", "00:30")], [])).toEqual({
      ok: false,
      code: "WINDOW_CROSSES_MIDNIGHT",
    });
  });

  it("QUOTA-11: 00:30–01:30 starts too early", () => {
    expect(validateSchedule([w(1, "00:30", "01:30")], [])).toEqual({
      ok: false,
      code: "WINDOW_TOO_EARLY",
    });
  });

  it("QUOTA-12: 20:00–21:00 and 20:30–21:30 overlap", () => {
    expect(validateSchedule([w(1, "20:00", "21:00"), w(1, "20:30", "21:30")], [])).toEqual({
      ok: false,
      code: "WINDOWS_OVERLAP",
    });
  });

  it("QUOTA-13: 20:00–21:00 and 21:00–22:00 are adjacent, not overlapping", () => {
    expect(validateSchedule([w(1, "20:00", "21:00"), w(1, "21:00", "22:00")], [])).toEqual({
      ok: true,
      value: true,
    });
  });

  it("QUOTA-13: the same windows on different days never overlap", () => {
    expect(validateSchedule([w(1, "20:00", "21:00"), w(2, "20:30", "21:30")], []).ok).toBe(true);
  });

  it("QUOTA-16: 23:00–24:00 ends at midnight and is valid", () => {
    expect(validateSchedule([w(1, "23:00", "24:00")], []).ok).toBe(true);
  });

  it("QUOTA-16: an end time of 00:00 means crossing midnight", () => {
    expect(validateSchedule([w(1, "23:00", "00:00")], [])).toEqual({
      ok: false,
      code: "WINDOW_CROSSES_MIDNIGHT",
    });
  });

  it("FEAS-04: 8.5 hours in one day exceeds the daily cap", () => {
    const schedule = [w(1, "08:00", "12:00"), w(1, "13:00", "17:30")];
    expect(validateSchedule(schedule, [])).toEqual({ ok: false, code: "DAILY_CAP" });
  });

  it("FEAS-05: a window overlapping protected hours is rejected", () => {
    const sleep: ProtectedBlock[] = [
      { weekday: 1, start: "22:00", end: "24:00" },
      { weekday: 1, start: "01:00", end: "07:00" },
    ];
    expect(validateSchedule([w(1, "21:30", "22:30")], sleep)).toEqual({
      ok: false,
      code: "OVERLAPS_PROTECTED",
    });
    expect(validateSchedule([w(2, "21:30", "22:30")], sleep).ok).toBe(true);
  });

  it("FEAS-08: exactly 8.0 hours in one day is valid", () => {
    const schedule = [w(1, "08:00", "12:00"), w(1, "13:00", "17:00")];
    expect(validateSchedule(schedule, []).ok).toBe(true);
  });
});
