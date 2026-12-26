import { GRADING } from "@repo/config";
import { addMinutes } from "@repo/core";
import { reasonOf } from "../jobs/reason";
import type { WorkDeps } from "./deps";
import { gradeSubmission, regrade } from "./grade";

/** The cron that finishes what no open page did: grades, closed quizzes, appeals (VER-08). */
export async function sweepGrading(deps: WorkDeps): Promise<void> {
  const now = deps.now();
  const due = await deps.work.dueGrading(now, addMinutes(now, -GRADING.SWEEP_DELAY_MIN));
  for (const { userId, taskId, attemptNo, kind } of due) {
    try {
      const run = kind === "appeal" ? regrade : gradeSubmission;
      await run(deps, userId, taskId, attemptNo);
      deps.log("graded", { taskId, attemptNo, kind });
    } catch (error) {
      deps.log("grading failed", { taskId, attemptNo, kind, reason: reasonOf(error) });
    }
  }
}
