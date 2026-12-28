import { applyChanges } from "./apply-changes";
import { attempt, type WatchDeps } from "./attempt";
import { watchSilent } from "./watchdog";

/** The hourly cron: changes that took effect (JOB-01), then contracts that went silent (JOB-03). */
export async function runHourly(deps: WatchDeps): Promise<void> {
  const now = deps.now();
  await attempt(deps, { kind: "apply-changes" }, async () => {
    const rows = await deps.store.dueChanges(now);
    for (const row of rows)
      await attempt(deps, { contractId: row.contractId, kind: "apply" }, () =>
        applyChanges(deps, row, now),
      );
    return rows.length;
  });
  await attempt(deps, { kind: "watchdog" }, async () => {
    await watchSilent(deps);
    return 0;
  });
}
