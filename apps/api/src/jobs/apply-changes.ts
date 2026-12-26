import {
  applyDueChanges,
  assessPlan,
  effectiveTerms,
  type Instant,
  remainingEstimate,
  timezoneAt,
} from "@repo/core";
import type { z } from "zod";
import type { WatchDeps } from "./attempt";
import { contractSetup } from "./contract-state";
import type { DueRow, StoredFeasibility } from "./watch-store";

/** JOB-02: the plan with the terms in force, against what is left of the hours estimated. */
function feasibility(row: z.output<typeof DueRow>, now: Instant): StoredFeasibility | null {
  const { protectedBlocks } = row;
  if (row.estimate === null) return null;
  const estimate = remainingEstimate(row.estimate, row.worked);
  const { terms, timezone } = contractSetup(row);
  const { schedule, deadline } = effectiveTerms(terms.base, terms.changes, now);
  const tz = timezoneAt(timezone.base, timezone.changes, now);
  const result = assessPlan({ estimate, schedule, protectedBlocks, deadline }, { now, tz });
  if (!result.ok) return null;
  const { verdict, reason, committedHours } = result.value;
  return { verdict, reason, committedHours, ...estimate };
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
