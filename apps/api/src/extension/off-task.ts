import {
  effectiveTerms,
  type Instant,
  type OffTaskReport,
  openSession,
  type Result,
  reportOffTask,
  type Unlock,
} from "@repo/core";
import { type ChangeDeps, change } from "../work/change";
import type { LoadedWork, WorkTask } from "../work/state";

/** SIG-04, SIG-05: the visits a browser reports, if they belong to the session that is open now. */
export function recordOffTask(
  deps: ChangeDeps,
  userId: string,
  reports: OffTaskReport[],
  unlocks: Unlock[],
): Promise<Result<LoadedWork, "NO_CONTRACT" | "TRY_AGAIN">> {
  return change(deps, userId, async (work, now: Instant) => {
    const session = openSession(work.state, now);
    const seen = session?.id === undefined ? [] : await deps.work.offTaskOf(userId, session.id);
    const { base, changes } = work.setup.terms;
    const { blacklist } = effectiveTerms(base, changes, now);
    const { state, events, accepted } = reportOffTask(
      work.state,
      { blacklist, unlocks },
      seen,
      reports,
      now,
    );
    if (accepted.length === 0) return { ok: true, value: { state: work.state, events: [] } };
    // A voided session starts over, also for what is measured from its start (VER-02, VER-04).
    const tasks = state.tasks.map((t) =>
      t.id === session?.taskId && t.status === "scheduled"
        ? ({ ...t, startedAt: null, sessionCode: null } as WorkTask)
        : t,
    );
    return {
      ok: true,
      value: { state: { ...state, tasks }, events, extras: { violations: accepted } },
    };
  });
}
