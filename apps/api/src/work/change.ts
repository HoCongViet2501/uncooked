import type { AppealState, CoreEvent, Instant, Result } from "@repo/core";
import type { Extras, LoadedWork } from "./state";
import { workPatch } from "./state";
import type { WorkStore } from "./work-store";

export type ChangeDeps = {
  work: WorkStore;
  now: () => Instant;
  /** What happened, after it was stored. */
  emit: (contractId: string, events: CoreEvent[]) => void;
};
export type Change = { state: AppealState; events: CoreEvent[]; extras?: Extras };

const TRIES = 3;

/**
 * Loads the contract, lets core change it and stores the result. If something else wrote in
 * between (another tab, the cron), core decides again on the new state.
 */
export async function change<C extends string>(
  deps: ChangeDeps,
  userId: string,
  apply: (work: LoadedWork, now: Instant) => Result<Change, C> | Promise<Result<Change, C>>,
): Promise<Result<LoadedWork, C | "NO_CONTRACT" | "TRY_AGAIN">> {
  for (let i = 0; i < TRIES; i++) {
    const work = await deps.work.loadWork(userId);
    if (work === null) return { ok: false, code: "NO_CONTRACT" };
    const result = await apply(work, deps.now());
    if (!result.ok) return result;
    const { state, events, extras } = result.value;
    if (state === work.state) return { ok: true, value: work };
    const patch = workPatch(work.state, state, extras ?? {});
    if (await deps.work.saveWork(work.contractId, work.revision, patch)) {
      if (events.length > 0) deps.emit(work.contractId, events);
      return { ok: true, value: { ...work, state } };
    }
  }
  return { ok: false, code: "TRY_AGAIN" };
}
