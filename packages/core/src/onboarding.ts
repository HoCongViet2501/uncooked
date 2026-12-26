import { RULES } from "@repo/config";
import { err, ok, type Result } from "./result";
import { addDays, isValidDate, localDate } from "./time";
import type { Instant, LocalDate } from "./types";

/** A goal normalised by AI (plan §7 step 2). */
export type Goal = {
  statement: string;
  metric: string;
  target: string;
  deadline: LocalDate;
  assumptions: string[];
  questions: string[];
};

/** ONB-01: a real date within [today + GOAL_MIN_DAYS, today + GOAL_MAX_DAYS], profile zone. */
export function checkDeadline(
  deadline: LocalDate,
  ctx: { now: Instant; tz: string },
): Result<LocalDate, "INVALID_DEADLINE" | "DEADLINE_TOO_SOON" | "DEADLINE_TOO_FAR"> {
  if (!isValidDate(deadline)) return err("INVALID_DEADLINE");
  const today = localDate(ctx.now, ctx.tz);
  if (deadline < addDays(today, RULES.GOAL_MIN_DAYS)) return err("DEADLINE_TOO_SOON");
  if (deadline > addDays(today, RULES.GOAL_MAX_DAYS)) return err("DEADLINE_TOO_FAR");
  return ok(deadline);
}

/**
 * ONB-01, ONB-02 (rules-spec §19): a goal is accepted only without open questions and with a
 * deadline within [today + GOAL_MIN_DAYS, today + GOAL_MAX_DAYS] in the profile's zone.
 */
export function validateGoal(
  goal: Goal,
  ctx: { now: Instant; tz: string },
): Result<
  Goal,
  "GOAL_NEEDS_ANSWERS" | "INVALID_DEADLINE" | "DEADLINE_TOO_SOON" | "DEADLINE_TOO_FAR"
> {
  if (goal.questions.length > 0) return err("GOAL_NEEDS_ANSWERS");
  const window = checkDeadline(goal.deadline, ctx);
  return window.ok ? ok(goal) : window;
}

export type ConfirmedGoal = Omit<Goal, "questions">;

/** ONB-03: the user's reviewed goal; edits must be complete and pass ONB-01 again. */
export function confirmGoal(
  goal: ConfirmedGoal,
  ctx: { now: Instant; tz: string },
): Result<
  ConfirmedGoal,
  "GOAL_INCOMPLETE" | "INVALID_DEADLINE" | "DEADLINE_TOO_SOON" | "DEADLINE_TOO_FAR"
> {
  const edited: ConfirmedGoal = {
    statement: goal.statement.trim(),
    metric: goal.metric.trim(),
    target: goal.target.trim(),
    deadline: goal.deadline,
    assumptions: goal.assumptions.map((a) => a.trim()).filter((a) => a !== ""),
  };
  if (edited.statement === "" || edited.metric === "" || edited.target === "")
    return err("GOAL_INCOMPLETE");
  const window = checkDeadline(edited.deadline, ctx);
  return window.ok ? ok(edited) : window;
}

/** ONB-02: a request may carry up to GOAL_CLARIFY_ROUNDS answered rounds. */
export function checkClarifyRound(answeredRounds: number): Result<true, "CLARIFY_LIMIT"> {
  return answeredRounds <= RULES.GOAL_CLARIFY_ROUNDS ? ok(true) : err("CLARIFY_LIMIT");
}

/** ONB-02: new questions are worth showing only if the user can still answer them. */
export function canAskAgain(answeredRounds: number): boolean {
  return answeredRounds < RULES.GOAL_CLARIFY_ROUNDS;
}
