import { describe, expect, it } from "vitest";
import { activeLockdown } from "./lockdown";
import { completePlan, coverNow, type RolloverInput, rolloverStep } from "./plan";
import { BASE_TERMS, makeDay, makeSettleState, makeTask, passed } from "./testing";
import { addMillis, addMinutes } from "./time";

const VN = "Asia/Ho_Chi_Minh";
const NY = "America/New_York";

function rollover(
  tz: string,
  tasks = [passed("2026-12-07T13:10:00.000Z", "2026-12-07T13:10:00.000Z")],
): RolloverInput {
  const day = makeDay("2026-12-07", tz);
  return {
    userId: "user-1",
    settle: { ...makeSettleState(day, tasks), unlocks: [], appeals: [] },
    next: null,
    terms: { base: BASE_TERMS, changes: [] },
    timezone: { base: tz, changes: [] },
    restDays: [],
  };
}

describe("rolloverStep", () => {
  it("PLAN-01: settlement happens before planning and DAY_SETTLED precedes DAY_PLANNED (Vietnam)", () => {
    const input = rollover(VN);
    const T = input.settle.day.endsAt;
    const step = rolloverStep(input, T);
    expect(step.state.settle.day.settledAt).toBe(T);
    const next = step.state.next;
    expect(next).toMatchObject({ date: "2026-12-08", tz: VN, quota: 2, plannedAt: null });
    if (next === null) return;
    const planned = completePlan(next, step.state.settle.day, next.planAfter ?? T);
    const events = [...step.events, ...(planned.ok ? planned.value.events : [])].map((e) => e.type);
    expect(events.indexOf("DAY_SETTLED")).toBeGreaterThanOrEqual(0);
    expect(events.indexOf("DAY_SETTLED")).toBeLessThan(events.indexOf("DAY_PLANNED"));
  });

  it("PLAN-01: before T(D) nothing is settled and no next day is created (New York)", () => {
    const input = rollover(NY);
    const step = rolloverStep(input, addMillis(input.settle.day.endsAt, -1));
    expect(step).toEqual({
      state: { settle: input.settle, next: null, needsPlanning: false },
      events: [],
    });
  });

  it("needsPlanning turns true at plan_after and the step is idempotent", () => {
    const input = rollover(VN);
    const T = input.settle.day.endsAt;
    const first = rolloverStep(input, T);
    const planAfterAt = first.state.next?.planAfter ?? T;
    const again = rolloverStep(
      {
        ...input,
        settle: { ...first.state.settle, unlocks: [], appeals: [] },
        next: first.state.next,
      },
      planAfterAt,
    );
    expect(again.events).toEqual([]);
    expect(again.state.next).toEqual(first.state.next);
    expect(again.state.needsPlanning).toBe(true);
    const early = rolloverStep(
      {
        ...input,
        settle: { ...first.state.settle, unlocks: [], appeals: [] },
        next: first.state.next,
      },
      addMillis(planAfterAt, -1),
    );
    expect(early.state.needsPlanning).toBe(planAfterAt === T);
  });

  it("BANK-05: during a bankrupt lockdown the next day is still planned", () => {
    const debts = Array.from({ length: 6 }, () =>
      makeTask({ isDebt: true, debtSince: "2026-12-06" }),
    );
    const input = rollover(VN, debts);
    const T = input.settle.day.endsAt;
    const step = rolloverStep(input, T);
    expect(activeLockdown(step.state.settle.lockdowns, addMinutes(T, 1))?.kind).toBe("bankrupt");
    expect(step.state.next?.quota).toBe(2);
    expect(
      rolloverStep(
        {
          ...input,
          settle: { ...step.state.settle, unlocks: [], appeals: [] },
          next: step.state.next,
        },
        addMinutes(T, 31),
      ).state.needsPlanning,
    ).toBe(true);
  });
});

describe("coverNow", () => {
  it.each([VN, NY])("DEBT-04: a verdict just after midnight has a day (%s)", (tz) => {
    const input = rollover(tz);
    const { day } = input.settle;
    expect(coverNow(input, [day], addMillis(day.endsAt, -1))).toEqual([day]);
    const days = coverNow(input, [day], day.endsAt);
    expect(days.map((d) => d.date)).toEqual(["2026-12-07", "2026-12-08"]);
    // The same day that rollover creates once the old one is settled.
    const { next } = rolloverStep(input, day.endsAt).state;
    expect(next).toMatchObject(days[1] ?? {});
  });
});
