import { RULES } from "@repo/config";
import { describe, expect, it } from "vitest";
import { buildDaySnapshot, checkPlanMissing, completePlan, newDayPlan, planAfter } from "./plan";
import { addMinutes, toMillis } from "./time";
import type { DayPlanState, ScheduleWindow } from "./types";

const VN = "Asia/Ho_Chi_Minh";
const NY = "America/New_York";

// 2026-12-08 is a Tuesday (weekday 2).
const schedule: ScheduleWindow[] = [
  { id: "tue-eve", weekday: 2, start: "20:00", end: "21:00" },
  { id: "tue-morn", weekday: 2, start: "07:00", end: "07:30" },
  { id: "mon", weekday: 1, start: "20:00", end: "22:00" },
];

function snapshot(tz: string, restDay = false) {
  return buildDaySnapshot({ date: "2026-12-08", tz, schedule, tasksPerHour: 2, restDay });
}

describe("plan", () => {
  it("PLAN-02: snapshot stores tz, windows, quota and quotaRef (Vietnam)", () => {
    const s = snapshot(VN);
    expect(s).toMatchObject({
      date: "2026-12-08",
      tz: VN,
      startsAt: "2026-12-07T17:00:00.000Z",
      endsAt: "2026-12-08T17:00:00.000Z",
      quota: 3,
      quotaRef: 1, // weekly 4 + 3 = 7 → ceil(7/7) = 1
    });
    expect(s.windows.map((w) => [w.id, w.startsAt, w.endsAt, w.tasks])).toEqual([
      ["tue-morn", "2026-12-08T00:00:00.000Z", "2026-12-08T00:30:00.000Z", 1],
      ["tue-eve", "2026-12-08T13:00:00.000Z", "2026-12-08T14:00:00.000Z", 2],
    ]);
  });

  it("PLAN-02: snapshot uses New York instants", () => {
    const s = snapshot(NY);
    expect(s.startsAt).toBe("2026-12-08T05:00:00.000Z");
    expect(s.windows[1]?.startsAt).toBe("2026-12-09T01:00:00.000Z");
    expect(s.quota).toBe(3);
  });

  it("PLAN-03: the snapshot does not change when the contract schedule changes later", () => {
    const s = snapshot(VN);
    const frozen = structuredClone(s);
    schedule.push({ id: "tue-late", weekday: 2, start: "22:00", end: "23:00" });
    expect(s).toEqual(frozen);
    schedule.pop();
  });

  it("PLAN-04: missing plan at the first window start emits PLAN_MISSING", () => {
    const next = newDayPlan(snapshot(VN), null);
    const first = next.windows[0]?.startsAt ?? "";
    expect(checkPlanMissing(next, addMinutes(first, -1))).toEqual([]);
    expect(checkPlanMissing(next, first)).toEqual([
      { type: "PLAN_MISSING", date: "2026-12-08", key: "2026-12-08" },
    ]);
    expect(checkPlanMissing({ ...next, plannedAt: first }, first)).toEqual([]);
  });

  it("PLAN-05: an approved rest day has quota 0 and no windows", () => {
    const s = snapshot(VN, true);
    expect(s.quota).toBe(0);
    expect(s.windows).toEqual([]);
    expect(checkPlanMissing(newDayPlan(s, null), s.endsAt)).toEqual([]);
  });

  it("windows starting before the day start are dropped (prepares TZ-05..07)", () => {
    const s = buildDaySnapshot({
      date: "2026-12-08",
      tz: VN,
      schedule,
      tasksPerHour: 2,
      restDay: false,
      startsAt: "2026-12-08T00:15:00.000Z",
    });
    expect(s.windows.map((w) => w.id)).toEqual(["tue-eve"]);
    expect(s.quota).toBe(2);
  });

  it("planAfter is deterministic and within PLAN_SPREAD_MIN", () => {
    const settledAt = "2026-12-07T17:00:00.000Z";
    expect(planAfter("user-1", settledAt)).toBe(planAfter("user-1", settledAt));
    for (let i = 0; i < 200; i++) {
      const offset = toMillis(planAfter(`user-${i}`, settledAt)) - toMillis(settledAt);
      expect(offset).toBeGreaterThanOrEqual(0);
      expect(offset).toBeLessThan(RULES.PLAN_SPREAD_MIN * 60_000);
    }
  });

  it("completePlan marks the day planned once the previous day is settled", () => {
    const current: DayPlanState = {
      ...newDayPlan(snapshot(VN), null),
      date: "2026-12-07",
      settledAt: null,
    };
    const next = newDayPlan(snapshot(VN), "2026-12-07T17:10:00.000Z");
    expect(completePlan(next, current, "2026-12-07T17:20:00.000Z")).toEqual({
      ok: false,
      code: "PREVIOUS_DAY_NOT_SETTLED",
    });
    const settled = { ...current, settledAt: "2026-12-07T17:00:00.000Z" };
    const result = completePlan(next, settled, "2026-12-07T17:20:00.000Z");
    expect(result.ok && result.value.state.plannedAt).toBe("2026-12-07T17:20:00.000Z");
    expect(result.ok && result.value.events).toEqual([
      { type: "DAY_PLANNED", date: "2026-12-08", quota: 3 },
    ]);
    if (!result.ok) return;
    expect(completePlan(result.value.state, settled, "2026-12-07T17:21:00.000Z")).toEqual({
      ok: false,
      code: "ALREADY_PLANNED",
    });
  });
});
