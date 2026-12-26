import { PLANNER } from "@repo/config";
import { addMinutes } from "@repo/core";
import type { EngineStore, PoolEntry, PoolSource } from "./engine-store";
import { type PlanDeps, planDay } from "./plan-day";
import { reasonOf } from "./reason";
import { settleOpenDay } from "./settle-day";

/** A run reads each shared pool once, however many users it plans for. */
function withPoolCache(store: EngineStore): EngineStore {
  const pools = new Map<PoolSource, Promise<PoolEntry[]>>();
  return {
    ...store,
    readPool(source, now) {
      const rows = pools.get(source) ?? store.readPool(source, now);
      pools.set(source, rows);
      return rows;
    },
  };
}

/** The five-minute cron: settle days that ended, then plan days that have no tasks yet. */
export async function runTick(input: PlanDeps): Promise<void> {
  const deps = { ...input, store: withPoolCache(input.store) };
  const now = deps.now();
  const due = await deps.store.dueDays(
    now,
    addMinutes(now, PLANNER.GUARD_LEAD_MIN),
    addMinutes(now, -PLANNER.LATE_START_MIN),
  );
  const run = async (contractId: string, kind: string, job: () => Promise<string>) => {
    try {
      deps.log("job", { contractId, kind, result: await job() });
    } catch (error) {
      // One broken contract must not stop the others.
      deps.log("job failed", { contractId, kind, reason: reasonOf(error) });
    }
  };
  const settle = due.filter((d) => d.kind === "settle");
  await Promise.all(
    settle.map((d) => run(d.contractId, d.kind, () => settleOpenDay(deps, d.contractId))),
  );
  // Template plans first: their windows are about to start.
  for (const kind of ["guard", "plan"] as const) {
    const days = due.filter((d) => d.kind === kind);
    await Promise.all(days.map((d) => run(d.contractId, kind, () => planDay(deps, d.contractId))));
  }
}
