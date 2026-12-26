import type { Instant } from "@repo/core";
import { LEETCODE_CORE_TAGS } from "@repo/playbooks";
import type { EngineStore, PoolEntry, PoolSource } from "./engine-store";
import { reasonOf } from "./reason";

export type RefreshDeps = Pick<EngineStore, "savePool"> & {
  problemsByTag: (tag: string) => Promise<PoolEntry[]>;
  models: () => Promise<PoolEntry[]>;
  /** `today`: YYYY-MM-DD. */
  repos: (today: string) => Promise<PoolEntry[]>;
  now: () => Instant;
  log: (message: string, info: Record<string, unknown>) => void;
};

/**
 * Daily refresh of the shared pools. A source that is down keeps its old rows, which stay usable
 * for PLANNER.POOL_MAX_AGE_DAYS.
 */
export async function refreshPools(deps: RefreshDeps): Promise<void> {
  async function attempt(part: string, read: () => Promise<PoolEntry[]>): Promise<PoolEntry[]> {
    try {
      return await read();
    } catch (error) {
      deps.log("pool source failed", { part, reason: reasonOf(error) });
      return [];
    }
  }
  const problems = new Map<string, PoolEntry>();
  // One after another: LeetCode has no published limit for this endpoint.
  for (const tag of LEETCODE_CORE_TAGS) {
    for (const row of await attempt(tag, () => deps.problemsByTag(tag))) problems.set(row.id, row);
  }
  const now = deps.now();
  const pools: [PoolSource, PoolEntry[]][] = [
    ["leetcode_pool", [...problems.values()]],
    ["hf_models", await attempt("hf_models", deps.models)],
    ["github_repos", await attempt("github_repos", () => deps.repos(now.slice(0, 10)))],
  ];
  for (const [source, rows] of pools) {
    if (rows.length === 0) continue;
    await deps.savePool(source, rows, now);
    deps.log("pool refreshed", { source, rows: rows.length });
  }
}
