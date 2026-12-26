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
  if (!isValidDate(goal.deadline)) return err("INVALID_DEADLINE");
  const today = localDate(ctx.now, ctx.tz);
  if (goal.deadline < addDays(today, RULES.GOAL_MIN_DAYS)) return err("DEADLINE_TOO_SOON");
  if (goal.deadline > addDays(today, RULES.GOAL_MAX_DAYS)) return err("DEADLINE_TOO_FAR");
  return ok(goal);
}

/** ONB-02: a request may carry up to GOAL_CLARIFY_ROUNDS answered rounds. */
export function checkClarifyRound(answeredRounds: number): Result<true, "CLARIFY_LIMIT"> {
  return answeredRounds <= RULES.GOAL_CLARIFY_ROUNDS ? ok(true) : err("CLARIFY_LIMIT");
}

/** ONB-02: new questions are worth showing only if the user can still answer them. */
export function canAskAgain(answeredRounds: number): boolean {
  return answeredRounds < RULES.GOAL_CLARIFY_ROUNDS;
}
