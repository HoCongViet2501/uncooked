import { applyDueChanges, effectiveTerms, type Instant, timezoneAt } from "@repo/core";
import type { z } from "zod";
import { checkPlan, type PlanCheck } from "../contract/feasibility";
import type { WatchDeps } from "./attempt";
import { contractSetup } from "./contract-state";
import type { DueRow } from "./watch-store";

/** JOB-02: the plan with the terms in force. */
function feasibility(row: z.output<typeof DueRow>, now: Instant): PlanCheck | null {
  const { terms, timezone } = contractSetup(row);
  const tz = timezoneAt(timezone.base, timezone.changes, now);
  return checkPlan(row, effectiveTerms(terms.base, terms.changes, now), { now, tz });
}

/** JOB-01, CHG-05: marks the changes that took effect. The signed terms stay as they are. */
export async function applyChanges(
  { store, emit }: WatchDeps,
  row: z.output<typeof DueRow>,
  now: Instant,
): Promise<"applied" | "changed"> {
  const { state, events } = applyDueChanges(row.changes, now);
  const applied = state.filter((c, i) => c !== row.changes[i]);
  const check = applied.some((c) => c.group === "schedule") ? feasibility(row, now) : null;
  const ids = applied.flatMap((c) => c.id ?? []);
  if (!(await store.saveChanges(row.contractId, row.revision, ids, now, check))) return "changed";
  emit(row.contractId, events);
  return "applied";
}
