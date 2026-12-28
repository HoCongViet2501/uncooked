import { GRADING } from "@repo/config";
import { addMinutes } from "@repo/core";
import { reasonOf } from "../jobs/reason";
import type { WorkDeps } from "./deps";
import { gradeSubmission, regrade } from "./grade";

/** The cron that finishes what no open page did: grades, closed quizzes, appeals (VER-08). */
export async function sweepGrading(deps: WorkDeps): Promise<void> {
  const now = deps.now();
  const due = await deps.work.dueGrading(
    now,
    addMinutes(now, -GRADING.SWEEP_DELAY_MIN),
    addMinutes(now, -GRADING.GIVE_UP_MIN),
  );
  const closing = due.filter((d) => d.closing).slice(0, GRADING.SWEEP_CLOSING);
  const ai = closing.length > 0 ? GRADING.SWEEP_AI_BESIDE_CLOSING : GRADING.SWEEP_AI;
  const rest = due.filter((d) => !d.closing).slice(0, ai);
  for (const { userId, taskId, attemptNo, kind } of [...closing, ...rest]) {
    try {
      if (kind === "appeal") await regrade(deps, userId, taskId, attemptNo);
      else await gradeSubmission(deps, userId, taskId, attemptNo, { byCron: true });
      deps.log("graded", { taskId, attemptNo, kind });
    } catch (error) {
      deps.log("grading failed", { taskId, attemptNo, kind, reason: reasonOf(error) });
    }
  }
}
