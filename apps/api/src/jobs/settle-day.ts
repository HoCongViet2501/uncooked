import { type CoreEvent, type Instant, rolloverStep } from "@repo/core";
import type { EngineStore } from "./engine-store";

export type JobDeps = {
  store: EngineStore;
  now: () => Instant;
  /** What happened, after it was stored. Notifications read it from M13 on. */
  emit: (contractId: string, events: CoreEvent[]) => void;
  log: (message: string, info: Record<string, unknown>) => void;
};

/**
 * Settles the open day of a contract and creates the next one (PLAN-01, SETTLE-01 to SETTLE-09).
 * "changed": something else wrote meanwhile; the next run loads the new state.
 */
export async function settleOpenDay(
  deps: Pick<JobDeps, "store" | "now" | "emit">,
  contractId: string,
): Promise<"settled" | "waiting" | "changed" | "none"> {
  const loaded = await deps.store.loadSettlement(contractId);
  if (loaded === null) return "none";
  const { settle: before, setup, revision } = loaded;
  const { state, events } = rolloverStep({ ...setup, settle: before, next: null }, deps.now());
  const { settle, next } = state;
  if (settle.day.settledAt === null || next === null) return "waiting";

  const known = new Set(before.tasks);
  const stored = await deps.store.saveSettlement(contractId, revision, {
    day: settle.day,
    streak: settle.streak,
    // Core returns untouched tasks as they are.
    tasks: settle.tasks.filter((t) => !known.has(t as (typeof before.tasks)[number])),
    sessions: settle.sessions.filter((s) => s.endedAt !== null),
    ledger: settle.ledger,
    lockdowns: settle.lockdowns,
    discipline: settle.discipline,
    next,
  });
  if (!stored) return "changed";
  deps.emit(contractId, events);
  return "settled";
}
