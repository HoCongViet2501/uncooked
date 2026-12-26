import { type AppealContext, coverNow, type Instant } from "@repo/core";
import type { LoadedWork } from "./state";

/** The day snapshots a verdict or an appeal may need, today included (coverNow). */
export const appealContext = (work: LoadedWork, now: Instant): AppealContext => ({
  days: coverNow(work.setup, work.days, now),
});
