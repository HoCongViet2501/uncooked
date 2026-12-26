import { GRADING } from "@repo/config";
import {
  addMinutes,
  appealWon,
  applyVerdict,
  codeMatches,
  decideSubmission,
  expireAppeals,
  gaveUp,
  type Instant,
  quizWindowEnd,
  requestAppeal,
  resolveAppeal,
  rubricTotal,
  type VerifierResults,
} from "@repo/core";
import { getRubric, type VerifyMethod } from "@repo/playbooks";
import { reasonOf } from "../jobs/reason";
import { change } from "./change";
import { appealContext } from "./context";
import type { WorkDeps } from "./deps";
import { imageType } from "./image";
import { closedQuiz } from "./quiz-run";
import { writeQuiz } from "./quiz-writer";
import {
  findTask,
  type Grade,
  type LoadedWork,
  type Results,
  type StoredResult,
  type SubmissionItem,
  type WorkTask,
} from "./state";
import { variantText } from "./variant";

const ok = <T>(value: T) => ({ ok: true as const, value });
type AiMethod = VerifyMethod & { type: "ai_text" | "ai_image" };
const isAi = (m: VerifyMethod): m is AiMethod => m.type === "ai_text" || m.type === "ai_image";

/** One AI verifier on one submission; null if it cannot be graded now (VER-04, VER-05). */
async function gradeWith(
  deps: WorkDeps,
  work: LoadedWork,
  task: WorkTask,
  item: SubmissionItem,
  method: AiMethod,
  except?: string,
): Promise<StoredResult | null> {
  const rubric = getRubric(method.rubricId);
  if (rubric === undefined) throw new Error(`Unknown rubric ${method.rubricId}`);
  const criteria = rubric.criteria.map(({ name, passHint }) => ({ name, passHint }));
  const { title, instructions, acceptance } = task;
  const input = {
    task: { title, instructions, acceptance },
    criteria,
    locale: work.locale,
    ...(except === undefined ? {} : { except }),
  };
  try {
    if (method.type === "ai_text") {
      const graded = await deps.gradeText({ ...input, text: item.payload.text ?? "" });
      const score = rubricTotal(rubric.criteria, graded.value.scores);
      return {
        result: score >= rubric.passScore ? "pass" : "fail",
        score,
        feedback: graded.value.feedback,
        model: graded.model,
        promptVersion: graded.promptVersion,
      };
    }
    const data = item.storagePath === null ? null : await deps.work.readImage(item.storagePath);
    const mediaType = data === null ? null : imageType(data);
    if (data === null || mediaType === null) return null;
    const graded = await deps.gradeImage({ ...input, image: { data, mediaType } });
    const score = rubricTotal(rubric.criteria, graded.value.scores);
    const coded =
      !method.requireSessionCode ||
      codeMatches(graded.value.codeSeen, item.payload.sessionCode ?? "");
    return {
      result: coded && score >= rubric.passScore ? "pass" : "fail",
      score,
      feedback: graded.value.feedback,
      model: graded.model,
      promptVersion: graded.promptVersion,
      ...(coded ? {} : { reason: "SESSION_CODE" as const }),
    };
  } catch (error) {
    deps.log("not graded", { taskId: task.id, verifier: method.type, reason: reasonOf(error) });
    return null;
  }
}

/** The text a quiz about the work is written from. */
const handedIn = (item: SubmissionItem): string | null =>
  item.payload.text || item.payload.diff || null;

const earlier = (a: Instant, b: Instant): Instant => (Date.parse(a) <= Date.parse(b) ? a : b);

/**
 * Works on what a submission still waits for: AI grades and a missing quiz. Only one run at a time
 * has it; whatever fails is tried again by the cron until GIVE_UP_MIN (VER-08).
 */
export async function gradeSubmission(
  deps: WorkDeps,
  userId: string,
  taskId: string,
  attemptNo: number,
): Promise<void> {
  const [work, item] = await Promise.all([
    deps.work.loadWork(userId),
    deps.work.loadSubmission(userId, taskId, attemptNo),
  ]);
  const task = work === null ? null : findTask(work.state, taskId);
  if (work === null || task === null || item === null || item.verdict !== null) return;
  const now = deps.now();
  if (!(await deps.work.claimSubmission(item.id, now, addMinutes(now, GRADING.CLAIM_MIN)))) return;

  const over = gaveUp(item.submittedAt, now);
  const results: Results = { ...item.results };
  let quizReady = item.quiz !== null;
  const skipped: StoredResult = { result: "skipped" };
  await Promise.all(
    item.verify.map(async (method) => {
      if (results[method.type] !== undefined) return;
      if (isAi(method)) {
        const graded = await gradeWith(deps, work, task, item, method);
        if (graded !== null) results[method.type] = graded;
        else if (over) results[method.type] = skipped;
      }
      if (method.type === "quiz" && !quizReady) {
        quizReady = await writeQuiz(deps, work, task, attemptNo, handedIn(item));
        if (!quizReady && over) results.quiz = skipped;
      }
    }),
  );

  const at = deps.now();
  const waiting = item.verify.some(
    (m) => results[m.type] === undefined && (m.type !== "quiz" || !quizReady),
  );
  // Otherwise only the user can move it on, until the quiz closes.
  const next = waiting
    ? earlier(addMinutes(at, GRADING.RETRY_MIN), addMinutes(item.submittedAt, GRADING.GIVE_UP_MIN))
    : quizWindowEnd(item.submittedAt, item.quiz?.createdAt ?? at);
  await deps.work.releaseSubmission(item.id, results, next);
  await decide(deps, userId, taskId, attemptNo);
}

function resultsOf(item: SubmissionItem, now: Instant): VerifierResults {
  const results: VerifierResults = {};
  for (const { type } of item.verify) results[type] = item.results[type]?.result;
  const quiz = closedQuiz(item, now);
  if (quiz !== null) results.quiz = quiz.passed ? "pass" : "fail";
  return results;
}

/** Score and feedback the user reads: those of the AI verifier, if there is one. */
function gradeOf(results: Results): Grade {
  const ai = Object.entries(results).find(([type]) => type.startsWith("ai_"))?.[1];
  return { score: ai?.score ?? null, feedback: ai?.feedback ?? null };
}

/** Applies the verdict once every verifier has a result (VER-09, DEBT-03 to DEBT-05). */
export async function decide(
  deps: WorkDeps,
  userId: string,
  taskId: string,
  attemptNo: number,
): Promise<void> {
  const item = await deps.work.loadSubmission(userId, taskId, attemptNo);
  if (item === null || item.verdict !== null) return;
  const decision = decideSubmission(
    item.verify.map((m) => m.type),
    resultsOf(item, deps.now()),
  );
  if (decision === null) return;
  await change(deps, userId, async (work, now) => {
    const verdict = { taskId, attemptNo, verdictAt: now, ...decision };
    const { state, events } = applyVerdict(work.state, verdict, appealContext(work, now));
    const variants = new Map();
    const failed = findTask(work.state, taskId);
    if (failed !== null && events.some((e) => e.type === "TASK_VARIANT_REQUESTED"))
      variants.set(taskId, await variantText(deps, work, failed));
    return ok({ state, events, extras: { grade: gradeOf(item.results), variants } });
  });
}

/** Appeals the latest verdict (APL-01 to APL-04), then has another model grade it (APL-08). */
export async function appealWork(deps: WorkDeps, userId: string, taskId: string) {
  const asked = await change(deps, userId, (work, now) =>
    requestAppeal(work.state, taskId, appealContext(work, now), now),
  );
  if (!asked.ok) return asked;
  const attemptNo = findTask(asked.value.state, taskId)?.attempts ?? 0;
  await regrade(deps, userId, taskId, attemptNo);
  return asked;
}

export async function regrade(
  deps: WorkDeps,
  userId: string,
  taskId: string,
  attemptNo: number,
): Promise<void> {
  const current = await change(deps, userId, (work, now) =>
    ok(expireAppeals(work.state, appealContext(work, now), now)),
  );
  const item = await deps.work.loadSubmission(userId, taskId, attemptNo);
  if (!current.ok || item === null) return;
  const work = current.value;
  const task = findTask(work.state, taskId);
  const verifier = task?.submissions.find((s) => s.attemptNo === attemptNo)?.verifier;
  const method = item.verify.filter(isAi).find((m) => m.type === verifier);
  const open = work.state.appeals.some(
    (a) => a.taskId === taskId && a.attemptNo === attemptNo && a.result === null,
  );
  if (task === null || method === undefined || !open) return;
  const now = deps.now();
  if (!(await deps.work.claimAppeal(item.id, now, addMinutes(now, GRADING.CLAIM_MIN)))) return;

  const first = item.results[method.type]?.model;
  const graded = await gradeWith(deps, work, task, item, method, first);
  if (graded === null) {
    await deps.work.retryAppeal(item.id, addMinutes(deps.now(), GRADING.APPEAL_RETRY_MIN));
    return;
  }
  const won = appealWon(
    item.verify.map((m) => m.type),
    resultsOf(item, now),
    method.type,
    graded.result === "pass" ? "pass" : "fail",
  );
  await change(deps, userId, (latest, resolvedAt) =>
    ok({
      ...resolveAppeal(
        latest.state,
        { taskId, attemptNo, won, resolvedAt },
        appealContext(latest, resolvedAt),
      ),
      extras: { grade: { score: graded.score ?? null, feedback: graded.feedback ?? null } },
    }),
  );
}
