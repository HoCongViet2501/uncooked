import { RULES } from "@repo/config";
import { describe, expect, it } from "vitest";
import { committedHours } from "./feasibility";
import { checkPlacementStep } from "./placement";
import {
  assessPlan,
  checkSchedule,
  checkScheduleStep,
  extendDeadline,
  splitOvernight,
  stretchRoadmap,
} from "./schedule-step";
import { onboardingStep } from "./sources";
import { addDays } from "./time";
import type { ProtectedBlock, ScheduleWindow, Weekday } from "./types";

const VN = "Asia/Ho_Chi_Minh";
const NY = "America/New_York";
const NOW = "2027-01-03T03:00:00.000Z"; // Sunday 10:00 in Vietnam, Saturday 22:00 in New York
const w = (weekday: Weekday, start: string, end: string) =>
  ({ id: `${weekday}-${start}`, weekday, start, end }) as ScheduleWindow;
const b = (weekday: Weekday, start: string, end: string, label?: string) =>
  ({ weekday, start, end, ...(label === undefined ? {} : { label }) }) as ProtectedBlock;
const weekdays = ([1, 2, 3, 4, 5] as Weekday[]).map((d) => w(d, "20:00", "22:00"));

describe("step order with the schedule (ONB-04)", () => {
  const at = (placementDone: boolean, scheduleAccepted: boolean) =>
    onboardingStep({
      goalConfirmed: true,
      missing: [],
      roadmapWeeks: 4,
      placementDone,
      scheduleAccepted,
      blockingDone: false,
    });

  it("ONB-04: an accepted schedule leads to blocking; without the placement it does not count", () => {
    expect(at(true, false)).toBe("schedule");
    expect(at(true, true)).toBe("blocking");
    expect(at(false, true)).toBe("placement");
  });

  it("ONB-07: the placement is done at every later step", () => {
    expect(checkPlacementStep("blocking")).toEqual({ ok: false, code: "PLACEMENT_DONE" });
  });
});

describe("saving the schedule (ONB-11)", () => {
  it("ONB-11: opens after the placement and stays open at later steps", () => {
    for (const step of ["goal", "sources", "placement"] as const)
      expect(checkScheduleStep(step)).toEqual({ ok: false, code: "PLACEMENT_REQUIRED" });
    for (const step of ["schedule", "blocking", "sign"] as const)
      expect(checkScheduleStep(step).ok).toBe(true);
  });

  it("ONB-11: protected hours over midnight become two blocks on neighbouring days", () => {
    expect(splitOvernight([b(7, "23:00", "06:00", "sleep"), b(3, "12:00", "13:00")])).toEqual({
      ok: true,
      value: [
        b(7, "23:00", "24:00", "sleep"),
        b(1, "00:00", "06:00", "sleep"),
        b(3, "12:00", "13:00"),
      ],
    });
    // Ending exactly at midnight stays one block.
    for (const end of ["00:00", "24:00"])
      expect(splitOvernight([b(2, "22:00", end)])).toEqual({
        ok: true,
        value: [b(2, "22:00", "24:00")],
      });
  });

  it("ONB-11: refuses invalid protected times", () => {
    for (const block of [b(1, "08:00", "08:00"), b(1, "24:00", "06:00"), b(1, "25:00", "26:00")])
      expect(splitOvernight([block])).toEqual({ ok: false, code: "INVALID_TIME" });
  });

  it("ONB-11: needs at least one window and passes the schedule rules of §2", () => {
    expect(checkSchedule({ windows: [], protectedBlocks: [] })).toEqual({
      ok: false,
      code: "SCHEDULE_EMPTY",
    });
    expect(checkSchedule({ windows: [w(1, "20:00", "20:20")], protectedBlocks: [] })).toEqual({
      ok: false,
      code: "WINDOW_TOO_SHORT",
    });
    expect(checkSchedule({ windows: weekdays, protectedBlocks: [b(6, "23:00", "07:00")] })).toEqual(
      {
        ok: true,
        value: { protectedBlocks: [b(6, "23:00", "24:00"), b(7, "00:00", "07:00")] },
      },
    );
  });

  it("ONB-11: Sunday night's sleep protects Monday morning", () => {
    expect(
      checkSchedule({
        windows: [w(1, "05:00", "06:00")],
        protectedBlocks: [b(7, "23:00", "06:00")],
      }),
    ).toEqual({ ok: false, code: "OVERLAPS_PROTECTED" });
  });
});

describe("feasibility of a draft (ONB-12)", () => {
  const plan = (minHours: number, maxHours: number, deadline = "2027-01-31") => ({
    estimate: { minHours, maxHours },
    schedule: weekdays,
    protectedBlocks: [],
    deadline,
  });

  it("ONB-12: counts from tomorrow in the profile's zone", () => {
    const vietnam = assessPlan(plan(10, 20), { now: NOW, tz: VN });
    const newYork = assessPlan(plan(10, 20), { now: NOW, tz: NY });
    if (!vietnam.ok || !newYork.ok) throw new Error("expected ok");
    expect(vietnam.value).toMatchObject({ verdict: "ok", shortHours: 0, feasibleDeadline: null });
    expect(vietnam.value.committedHours).toBeCloseTo(36.27, 2); // FEAS-07
    expect(newYork.value.committedHours).toBeCloseTo(
      committedHours(weekdays, "2027-01-03", "2027-01-31"),
      6,
    );
  });

  it("ONB-12: too few hours gives the missing hours and the earliest deadline that has enough", () => {
    const result = assessPlan(plan(60, 100), { now: NOW, tz: VN });
    if (!result.ok) throw new Error("expected ok");
    const { feasibleDeadline, shortHours, verdict, reason } = result.value;
    expect([verdict, reason]).toEqual(["reject", "INSUFFICIENT_HOURS"]);
    expect(shortHours).toBeCloseTo(23.73, 2);
    if (feasibleDeadline === null) throw new Error("expected a deadline");
    // Enough for every start within the slack; one day earlier is not.
    const worst = (deadline: string) =>
      Math.min(
        ...Array.from({ length: RULES.DEADLINE_SLACK_DAYS + 1 }, (_, slip) =>
          committedHours(weekdays, addDays("2027-01-04", slip), deadline),
        ),
      );
    expect(worst(feasibleDeadline)).toBeGreaterThanOrEqual(60);
    expect(worst(addDays(feasibleDeadline, -1))).toBeLessThan(60);
    expect(assessPlan(plan(60, 100, feasibleDeadline), { now: NOW, tz: VN })).toMatchObject({
      value: { verdict: "ok_with_warning" },
    });
  });

  it("ONB-12: the offered deadline still works in the next days, and so does every later one", () => {
    const monday = [w(1, "20:00", "22:00")];
    for (const schedule of [weekdays, monday, [...weekdays, w(6, "08:00", "16:00")]]) {
      const check = (deadline: string, now: string) =>
        assessPlan(
          { estimate: { minHours: 20, maxHours: 30 }, schedule, protectedBlocks: [], deadline },
          { now, tz: VN },
        );
      const first = check("2027-01-10", NOW);
      const offered = first.ok ? first.value.feasibleDeadline : null;
      if (offered === null) throw new Error("expected a deadline");
      for (let day = 0; day <= RULES.DEADLINE_SLACK_DAYS; day++) {
        const now = `${addDays("2027-01-03", day)}T03:00:00.000Z`;
        expect(check(offered, now)).not.toMatchObject({ value: { verdict: "reject" } });
      }
      for (let later = 1; later <= 60; later++)
        expect(check(addDays(offered, later), NOW)).not.toMatchObject({
          value: { verdict: "reject" },
        });
    }
  });

  it("ONB-12: no deadline is offered when even GOAL_MAX_DAYS is too short", () => {
    expect(assessPlan(plan(3000, 4000), { now: NOW, tz: VN })).toMatchObject({
      value: { verdict: "reject", feasibleDeadline: null },
    });
  });

  it("ONB-12: a deadline that has passed counts zero hours, and a bad estimate is an error", () => {
    expect(assessPlan(plan(1, 2, "2027-01-01"), { now: NOW, tz: VN })).toMatchObject({
      value: { verdict: "reject", committedHours: 0 },
    });
    expect(assessPlan(plan(5, 2), { now: NOW, tz: VN })).toEqual({
      ok: false,
      code: "INVALID_ESTIMATE",
    });
  });
});

describe("moving the deadline (ONB-13)", () => {
  const ctx = { now: NOW, tz: VN };

  it("ONB-13: only later dates that pass ONB-01", () => {
    expect(extendDeadline("2027-01-31", "2027-02-01", ctx)).toEqual({
      ok: true,
      value: "2027-02-01",
    });
    for (const same of ["2027-01-31", "2027-01-30"])
      expect(extendDeadline("2027-01-31", same, ctx)).toEqual({
        ok: false,
        code: "DEADLINE_NOT_LATER",
      });
    expect(extendDeadline("2027-01-31", "2029-01-31", ctx)).toEqual({
      ok: false,
      code: "DEADLINE_TOO_FAR",
    });
    expect(extendDeadline("2027-01-31", "2027-02-30", ctx)).toEqual({
      ok: false,
      code: "INVALID_DEADLINE",
    });
  });

  it("ONB-13: the roadmap keeps its phases in order, stretched over the new weeks", () => {
    const same = (x: string, y: string) => x === y;
    expect(stretchRoadmap(["a", "a", "b", "c"], same, 8).join("")).toBe("aaaabbcc");
    // A phase that returns later is a phase of its own.
    expect(stretchRoadmap(["a", "b", "a"], same, 6).join("")).toBe("aabbaa");
    // Weeks may have passed since the roadmap was built; every phase keeps a week.
    expect(stretchRoadmap(["a", "b", "c"], same, 2).join("")).toBe("abc");
    expect(stretchRoadmap([], same, 4)).toEqual([]);
  });
});
