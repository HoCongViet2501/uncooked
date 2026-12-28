import { reasonOf } from "./reason";
import type { JobDeps } from "./settle-day";
import type { WatchStore } from "./watch-store";

export type WatchDeps = Pick<JobDeps, "now" | "emit" | "log"> & { store: WatchStore };

/** One job of a run. What goes wrong is logged and never stops the next one (JOB-07). */
export async function attempt(
  { log }: Pick<WatchDeps, "log">,
  info: { kind: string; contractId?: string },
  job: () => Promise<string | number>,
): Promise<void> {
  try {
    const result = await job();
    if (result !== 0) log("job", { ...info, result });
  } catch (error) {
    log("job failed", { ...info, reason: reasonOf(error) });
  }
}
