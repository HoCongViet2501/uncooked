import {
  assessPlan,
  type ContractTerms,
  type Instant,
  type ProtectedBlock,
  remainingEstimate,
  type WorkedDay,
} from "@repo/core";
import { z } from "zod";

/** What the check of a contract under way needs besides its terms (JOB-02). */
export const PlanFacts = z.object({
  estimate: z.object({ minHours: z.number(), maxHours: z.number() }).nullable(),
  /** Settled days that had a plan. */
  worked: z.array(z.object({ hours: z.number(), quota: z.number(), passed: z.number() })),
});

export type PlanCheck = {
  verdict: "ok" | "ok_with_warning" | "reject";
  reason: string | null;
  committedHours: number;
  /** What is left of the estimate. */
  minHours: number;
  maxHours: number;
};

/** JOB-02: the hours until the deadline against what is left of the hours estimated. */
export function checkPlan(
  facts: {
    estimate: { minHours: number; maxHours: number } | null;
    worked: WorkedDay[];
    protectedBlocks: ProtectedBlock[];
  },
  { schedule, deadline }: ContractTerms,
  ctx: { now: Instant; tz: string },
): PlanCheck | null {
  if (facts.estimate === null) return null;
  const estimate = remainingEstimate(facts.estimate, facts.worked);
  const { protectedBlocks } = facts;
  const result = assessPlan({ estimate, schedule, protectedBlocks, deadline }, ctx);
  if (!result.ok) return null;
  const { verdict, reason, committedHours } = result.value;
  return { verdict, reason, committedHours, ...estimate };
}
