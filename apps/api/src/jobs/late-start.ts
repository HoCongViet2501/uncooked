import { RULES } from "@repo/config";
import { addMinutes, lateStart } from "@repo/core";
import { attempt, type WatchDeps } from "./attempt";

/** JOB-05: windows that nobody started in time, whether or not a browser is open. */
export async function recordLateStarts(deps: WatchDeps): Promise<void> {
  const { store } = deps;
  const now = deps.now();
  await attempt(deps, { kind: "late-start" }, async () => {
    const rows = await store.late(now, addMinutes(now, -RULES.START_VIOLATION_MIN));
    const late = rows.flatMap(({ userId, day, tasks, sessions }) => {
      const found = lateStart({ today: day, tasks, sessions }, now);
      return found === null ? [] : [{ userId, ...found }];
    });
    if (late.length > 0) await store.recordLateStarts(late, now);
    return late.length;
  });
}
