import { templateTask } from "@repo/voice";
import type { NewTask } from "../jobs/engine-store";
import { nextOfType } from "../jobs/plan-day";
import { reasonOf } from "../jobs/reason";
import type { WorkDeps } from "./deps";
import type { LoadedWork, WorkTask } from "./state";

/** The task again as it was, when there is no other candidate (VER-12). */
function sameAgain(work: LoadedWork, task: WorkTask): NewTask {
  const { taskType, candidateId, title, instructions, acceptance, timeboxMin } = task;
  return {
    windowId: "",
    taskType,
    candidateId: candidateId ?? "",
    title,
    why: templateTask(taskType, title, timeboxMin, work.locale)?.why ?? "",
    instructions,
    acceptance,
    timeboxMin,
    difficulty: null,
    verify: task.verify,
    allowedDomains: task.allowedDomains,
    model: null,
    promptVersion: null,
    quiz: null,
  };
}

/** The text of the task that replaces a failed one. It never fails: a verdict waits for it. */
export async function variantText(
  deps: WorkDeps,
  work: LoadedWork,
  failed: WorkTask,
): Promise<NewTask> {
  const offerDeps = { store: deps.engine, now: deps.now, log: deps.log };
  try {
    return (await nextOfType(offerDeps, work.contractId, failed)) ?? sameAgain(work, failed);
  } catch (error) {
    deps.log("variant repeated", { taskId: failed.id, reason: reasonOf(error) });
    return sameAgain(work, failed);
  }
}
