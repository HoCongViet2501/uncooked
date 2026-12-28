import { AiUnavailableError } from "@repo/ai";
import { GRADING } from "@repo/config";
import {
  addMinutes,
  aiVerdict,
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

/** Without a result the AI was out of reach, unless it refused what it was given (VER-08). */
type Graded = {
  result: StoredResult | null;
  refusal: AiUnavailableError["refusal"];
};
const UNREADABLE: StoredResult = { result: "fail", reason: "UNREADABLE" };

/** One AI verifier on one submission (VER-04, VER-05). */
async function gradeWith(
  deps: WorkDeps,
  work: LoadedWork,
  task: WorkTask,
  item: SubmissionItem,
  method: AiMethod,
  except?: string,
): Promise<Graded> {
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
  const graded = (
    { value, model, promptVersion }: Awaited<ReturnType<WorkDeps["gradeText"]>>,
    coded: boolean,
  ): Graded => {
    const score = rubricTotal(rubric.criteria, value.scores);
    return {
      refusal: null,
      result: {
        result: aiVerdict(score, rubric.passScore, coded),
        score,
        feedback: value.feedback,
        model,
        promptVersion,
        ...(coded ? {} : { reason: "SESSION_CODE" as const }),
      },
    };
  };
  try {
    if (method.type === "ai_text")
      return graded(await deps.gradeText({ ...input, text: item.payload.text ?? "" }), true);
    const data = item.storagePath === null ? null : await deps.work.readImage(item.storagePath);
    const mediaType = data === null ? null : imageType(data);
    if (data === null || mediaType === null) return { result: null, refusal: null };
    const seen = await deps.gradeImage({ ...input, image: { data, mediaType } });
    const code = item.payload.sessionCode ?? "";
    return graded(seen, !method.requireSessionCode || codeMatches(seen.value.codeSeen, code));
  } catch (error) {
    deps.log("not graded", { taskId: task.id, verifier: method.type, reason: reasonOf(error) });
    const refusal = error instanceof AiUnavailableError ? error.refusal : null;
    return { result: null, refusal };
  }
}

/** The text a quiz about the work is written from. */
const handedIn = (item: SubmissionItem): string | null =>
  item.payload.text || item.payload.diff || null;

const earlier = (a: Instant, b: Instant): Instant => (Date.parse(a) <= Date.parse(b) ? a : b);

/** Fills `results` with what the AI finds. True if the quiz is there or not needed. */
async function askAi(
  deps: WorkDeps,
  work: LoadedWork,
  task: WorkTask,
  item: SubmissionItem,
  results: Results,
  byCron: boolean,
): Promise<boolean> {
  const open = item.verify.filter((m) => results[m.type] === undefined);
  const grading = Promise.all(
    open.filter(isAi).map(async (method) => ({
      type: method.type,
      ...(await gradeWith(deps, work, task, item, method)),
    })),
  );
  const needsQuiz = open.some((m) => m.type === "quiz") && item.quiz === null;
  const write = () => writeQuiz(deps, work, task, item.attemptNo, handedIn(item));
  // Someone waits for the page. The cron saves its requests instead: without AI for the grade
  // there is none for the quiz.
  const early = needsQuiz && !byCron ? write() : null;
  const graded = await grading;
  const down = graded.some((g) => g.result === null && g.refusal === null);
  const quizReady = !needsQuiz || (await (early ?? (down ? false : write())));
  for (const { type, result, refusal } of graded) {
    // HTTP 400 may also be our own mistake. If the AI wrote a quiz, it is not.
    const refused = refusal === "content" || (refusal === "request" && quizReady);
    const found = result ?? (refused ? UNREADABLE : null);
    if (found !== null) results[type] = found;
  }
  return quizReady;
}

/**
 * Works on what a submission still waits for: AI grades and a missing quiz. Only one run at a time
 * has it; whatever fails is tried again by the cron until GIVE_UP_MIN (VER-08).
 */
export async function gradeSubmission(
  deps: WorkDeps,
  userId: string,
  taskId: string,
  attemptNo: number,
  { byCron = false } = {},
): Promise<void> {
  const [work, item] = await Promise.all([
    deps.work.loadWork(userId),
    deps.work.loadSubmission(userId, taskId, attemptNo),
  ]);
  const task = work === null ? null : findTask(work.state, taskId);
  if (work === null || task === null || item === null || item.verdict !== null) return;
  const now = deps.now();
  const late = gaveUp(item.submittedAt, now);
  // A run that dies leaves only this count, so a late second one must not do the same again. Runs
  // of the page do not count: the user can cut those off.
  const closing = late && item.tries > 0;
  const tries = item.tries + (byCron && !closing ? 1 : 0);
  const until = addMinutes(now, GRADING.CLAIM_MIN);
  if (!(await deps.work.claimSubmission(item.id, now, until, tries))) return;

  const results: Results = { ...item.results };
  const quizReady = closing
    ? item.quiz !== null
    : await askAi(deps, work, task, item, results, byCron);
  if (late)
    for (const { type } of item.verify)
      if (type !== "quiz" || !quizReady) results[type] ??= { result: "skipped" };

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
  const { result, refusal } = await gradeWith(deps, work, task, item, method, first);
  const graded = result ?? (refusal === "content" ? UNREADABLE : null);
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
