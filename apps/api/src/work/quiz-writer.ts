import { AiUnavailableError } from "@repo/ai";
import { effectiveTerms, shuffleOptions } from "@repo/core";
import { getPlaybook, type VerifyMethod } from "@repo/playbooks";
import { reasonOf } from "../jobs/reason";
import type { WorkDeps } from "./deps";
import type { LoadedWork, WorkTask } from "./state";

export const quizOf = (verify: VerifyMethod[]) => verify.find((m) => m.type === "quiz");

/** Writes and stores the quiz of one attempt (VER-07, VER-11). False if no model could. */
export async function writeQuiz(
  deps: WorkDeps,
  work: LoadedWork,
  task: WorkTask,
  version: number,
  handedIn: string | null,
): Promise<boolean> {
  const quiz = quizOf(task.verify);
  if (quiz === undefined) return false;
  const terms = effectiveTerms(work.setup.terms.base, work.setup.terms.changes, deps.now());
  const playbook = getPlaybook(terms.playbook.slug, terms.playbook.version);
  const type = playbook?.taskTypes.find((t) => t.id === task.taskType);
  try {
    const { value, model, promptVersion } = await deps.writeTaskQuiz({
      task: {
        title: task.title,
        description: type?.description ?? "",
        detail: [...task.instructions, ...task.acceptance].join("\n"),
      },
      work: handedIn,
      asked: await deps.work.askedQuestions(work.userId, task.id),
      count: quiz.questions,
      locale: work.locale,
    });
    const items = value.map((q) => shuffleOptions(q, deps.random));
    await deps.work.addQuiz(work.userId, task.id, version, {
      items: items.map(({ question, options }) => ({ question, options })),
      answers: items.map((q) => q.answer),
      model,
      promptVersion,
    });
    return true;
  } catch (error) {
    // A filter stopped at the work itself; the quiz can still be about the task (VER-08).
    if (error instanceof AiUnavailableError && error.refusal === "content" && handedIn !== null)
      return writeQuiz(deps, work, task, version, null);
    deps.log("quiz not written", { taskId: task.id, version, reason: reasonOf(error) });
    return false;
  }
}
