import { DayPlan } from "./schema";
import type { Candidate } from "./fixture";

export type ValidationResult =
  | { ok: true; plan: DayPlan }
  | { ok: false; reason: "schema" | "unknown_candidate" | "duplicate_candidate" | "task_count"; detail: string };

/** Zod-parse an LLM output and check every candidateId against the pool (CLAUDE.md rule 4). */
export function validateDayPlan(raw: unknown, pool: Candidate[], tasksNeeded: number): ValidationResult {
  const parsed = DayPlan.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, reason: "schema", detail: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
  }
  const plan = parsed.data;
  if (plan.tasks.length !== tasksNeeded) {
    return { ok: false, reason: "task_count", detail: `got ${plan.tasks.length}, want ${tasksNeeded}` };
  }
  const known = new Set(pool.map((c) => c.candidateId));
  const unknown = plan.tasks.find((t) => !known.has(t.candidateId));
  if (unknown) return { ok: false, reason: "unknown_candidate", detail: unknown.candidateId };
  const ids = plan.tasks.map((t) => t.candidateId);
  if (new Set(ids).size !== ids.length) {
    return { ok: false, reason: "duplicate_candidate", detail: ids.join(",") };
  }
  return { ok: true, plan };
}
