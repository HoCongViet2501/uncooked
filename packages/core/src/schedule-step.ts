import { RULES } from "@repo/config";
import {
  checkFeasibility,
  committedHours,
  earliestDeadline,
  type Feasibility,
} from "./feasibility";
import { checkDeadline } from "./onboarding";
import { isValidWindowTime, type ScheduleError, validateSchedule } from "./quota";
import { err, ok, type Result } from "./result";
import { layoutRoadmap, type OnboardingStep } from "./sources";
import { addDays, localDate } from "./time";
import type { Instant, LocalDate, ProtectedBlock, ScheduleWindow, Weekday } from "./types";

type Clock = { now: Instant; tz: string };

const nextDay = (d: Weekday): Weekday => ((d % 7) + 1) as Weekday;

/** ONB-11: the schedule opens once the placement has a result, and stays open for changes. */
export function checkScheduleStep(step: OnboardingStep): Result<undefined, "PLACEMENT_REQUIRED"> {
  return step === "goal" || step === "sources" || step === "placement"
    ? err("PLACEMENT_REQUIRED")
    : ok(undefined);
}

/** ONB-11: protected hours such as sleep may cross midnight; they become one block per day. */
export function splitOvernight<T extends ProtectedBlock>(blocks: T[]): Result<T[], "INVALID_TIME"> {
  const split: T[] = [];
  for (const block of blocks) {
    const { start, end } = block;
    if (!isValidWindowTime(start, "start") || !isValidWindowTime(end, "end") || start === end)
      return err("INVALID_TIME");
    if (start < end) split.push(block);
    else {
      split.push({ ...block, end: "24:00" });
      if (end !== "00:00")
        split.push({ ...block, weekday: nextDay(block.weekday), start: "00:00", end });
    }
  }
  return ok(split);
}

/** ONB-11: a schedule worth saving, with its protected hours split by day. */
export function checkSchedule<T extends ProtectedBlock>(input: {
  windows: ScheduleWindow[];
  protectedBlocks: T[];
}): Result<{ protectedBlocks: T[] }, "SCHEDULE_EMPTY" | ScheduleError> {
  if (input.windows.length === 0) return err("SCHEDULE_EMPTY");
  const blocks = splitOvernight(input.protectedBlocks);
  if (!blocks.ok) return blocks;
  const valid = validateSchedule(input.windows, blocks.value);
  return valid.ok ? ok({ protectedBlocks: blocks.value }) : valid;
}

export type PlanAssessment = Feasibility & {
  /** Hours missing to reach the lower end of the estimate; 0 if there are enough. */
  shortHours: number;
  /** With too few hours: a later deadline that has enough, even if the start slips a little. */
  feasibleDeadline: LocalDate | null;
};

/** ONB-12: committed hours from tomorrow (the first day if signed today) against the estimate. */
export function assessPlan(
  input: {
    estimate: { minHours: number; maxHours: number };
    schedule: ScheduleWindow[];
    protectedBlocks: ProtectedBlock[];
    deadline: LocalDate;
  },
  ctx: Clock,
): Result<PlanAssessment, "INVALID_ESTIMATE"> {
  const today = localDate(ctx.now, ctx.tz);
  const from = addDays(today, 1);
  const checked = checkFeasibility({ ...input, from });
  if (!checked.ok) return checked;
  if (checked.value.reason !== "INSUFFICIENT_HOURS")
    return ok({ ...checked.value, shortHours: 0, feasibleDeadline: null });
  const [earliest = from] = [addDays(today, RULES.GOAL_MIN_DAYS), addDays(input.deadline, 1)].sort(
    (a, b) => b.localeCompare(a),
  );
  // The exact edge would be rejected again tomorrow, so the offer also covers the hours that are
  // lost if the start slips by up to DEADLINE_SLACK_DAYS.
  const slips = Array.from({ length: RULES.DEADLINE_SLACK_DAYS }, (_, day) =>
    committedHours(input.schedule, from, addDays(from, day)),
  );
  const needed = input.estimate.minHours + Math.max(0, ...slips);
  return ok({
    ...checked.value,
    shortHours: input.estimate.minHours - checked.value.committedHours,
    feasibleDeadline: earliestDeadline(input.schedule, needed, {
      from,
      earliest,
      latest: addDays(today, RULES.GOAL_MAX_DAYS),
    }),
  });
}

/** ONB-13: the deadline only moves later, within ONB-01. */
export function extendDeadline(
  current: LocalDate,
  next: LocalDate,
  ctx: Clock,
): Result<
  LocalDate,
  "DEADLINE_NOT_LATER" | "INVALID_DEADLINE" | "DEADLINE_TOO_SOON" | "DEADLINE_TOO_FAR"
> {
  const window = checkDeadline(next, ctx);
  if (!window.ok && window.code === "INVALID_DEADLINE") return window;
  if (next <= current) return err("DEADLINE_NOT_LATER");
  return window;
}

/** ONB-13: the same phases in the same order over a new number of weeks (at least one each). */
export function stretchRoadmap<T>(
  weeks: T[],
  samePhase: (a: T, b: T) => boolean,
  totalWeeks: number,
): T[] {
  const phases: { week: T; weeks: number }[] = [];
  for (const week of weeks) {
    const last = phases.at(-1);
    if (last !== undefined && samePhase(last.week, week)) last.weeks += 1;
    else phases.push({ week, weeks: 1 });
  }
  const laid = layoutRoadmap(phases, Math.max(totalWeeks, phases.length));
  return laid.ok ? laid.value.map((p) => p.week) : [];
}
