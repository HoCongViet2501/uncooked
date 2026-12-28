import { GRADING } from "@repo/config";
import {
  canAppeal,
  type Instant,
  leftUnsubmitted,
  openSession,
  sessionLapsesAt,
  sessionLimitMin,
  sessionVoided,
  startBlock,
} from "@repo/core";
import { candidateUrl, getTaskType } from "@repo/playbooks";
import { Hono } from "hono";
import { z } from "zod";
import type { AuthVariables } from "../auth";
import type { BoardStore } from "../board/board-store";
import { appealContext } from "../work/context";
import type { WorkDeps } from "../work/deps";
import { appealWork, gradeSubmission, regrade } from "../work/grade";
import { takeQuiz } from "../work/quiz";
import { closedQuiz } from "../work/quiz-run";
import { quizOf } from "../work/quiz-writer";
import { findTask, type LoadedWork, type SubmissionItem, type WorkTask } from "../work/state";
import { prepareUpload, startWork, submitWork } from "../work/submit";

export type TaskDeps = { tasks: WorkDeps; board: BoardStore };

const UploadBody = z.strictObject({ type: z.enum(GRADING.IMAGE_TYPES) });
const SubmitBody = z.strictObject({
  text: z.string().trim().max(GRADING.TEXT_MAX_CHARS).optional(),
  pastedChars: z.number().int().nonnegative().optional(),
  imagePath: z.string().max(200).optional(),
});
const QuizBody = z.strictObject({
  /** Null to see the open question. */
  answer: z
    .strictObject({ question: z.number().int().min(0), option: z.number().int().min(0).max(3) })
    .nullable(),
});

const STATUS: Record<string, 404 | 422 | 429 | 503> = {
  NOT_FOUND: 404,
  NOT_ACCEPTED_YET: 422,
  COMMIT_NOT_FOUND: 422,
  TEXT_TOO_SHORT: 422,
  TEXT_PASTED: 422,
  IMAGE_REQUIRED: 422,
  NO_IMAGE_NEEDED: 422,
  LEETCODE_DOWN: 503,
  GITHUB_DOWN: 503,
  QUIZ_NOT_READY: 503,
  TRY_AGAIN: 503,
  TOO_SOON: 429,
};
/** Everything else is about the state the task is in. */
const statusOf = (code: string) => STATUS[code] ?? 409;

type QuizState = "none" | "preparing" | "open" | "running" | "done";

function quizState(item: SubmissionItem, now: Instant): QuizState {
  if (quizOf(item.verify) === undefined || item.results.quiz !== undefined) return "none";
  if (item.quiz === null) return "preparing";
  if (closedQuiz(item, now) !== null) return "done";
  const { questionStartedAt, responses } = item.quiz;
  return questionStartedAt === null && responses.length === 0 ? "open" : "running";
}

/** What the page shows of a submission. Nothing of the quiz but its state (rule 6). */
function submissionView(task: WorkTask, item: SubmissionItem, work: LoadedWork, now: Instant) {
  const { verdict, attemptNo, submittedAt, results, verify } = item;
  const decided = task.submissions.find((s) => s.attemptNo === attemptNo);
  const ai = Object.values(results).find((r) => r?.reason !== undefined);
  const appeal = work.state.appeals.find((a) => a.taskId === task.id && a.attemptNo === attemptNo);
  return {
    attemptNo,
    submittedAt,
    verdict,
    verifier: decided?.verifier ?? null,
    // Until the verdict the user finishes the quiz without knowing the grade.
    score: verdict === null ? null : item.grade.score,
    feedback: verdict === null ? null : item.grade.feedback,
    reason: verdict === "fail" ? (ai?.reason ?? null) : null,
    grading: verify
      .map((m) => m.type)
      .filter((type) => type !== "quiz" && results[type] === undefined),
    quiz: verdict === null ? quizState(item, now) : "none",
    quizScore:
      verdict === null || item.quiz === null || item.quiz.score === null
        ? null
        : { correct: item.quiz.score, total: item.quiz.items.length },
    appeal: appeal === undefined ? null : (appeal.result ?? "pending"),
  };
}

/** Rule 4: only code builds links. Null if the task is about the user's own material. */
function taskLink({ taskType, candidateId }: WorkTask): string | null {
  const source = getTaskType(taskType)?.source;
  return source === undefined || candidateId === null ? null : candidateUrl(source, candidateId);
}

/** Plan §18, rules-spec §20. Handlers parse, call apps/api/src/work and answer with the task. */
export function taskRoutes({ tasks: deps, board }: TaskDeps) {
  async function view(userId: string, taskId: string) {
    const work = await deps.work.loadWork(userId);
    const task = work === null ? null : findTask(work.state, taskId);
    if (work === null || task === null) return null;
    const now = deps.now();
    const open = openSession(work.state, now);
    const context = appealContext(work, now);
    const [item, [text]] = await Promise.all([
      task.attempts === 0 ? null : deps.work.loadSubmission(userId, taskId, task.attempts),
      board.taskTexts(userId, [taskId]),
    ]);
    const { id, date, status, attempts, isDebt, title, instructions, acceptance, verify } = task;
    return {
      now,
      id,
      date,
      status,
      attempts,
      isDebt,
      title,
      why: text?.why ?? null,
      link: taskLink(task),
      instructions,
      acceptance,
      verify,
      timeboxMin: task.timeboxMin,
      limitMin: sessionLimitMin(task),
      blocked: startBlock(work.state, taskId, context, now),
      // The last session closed and nothing was handed in (BOARD-07).
      lapsed: leftUnsubmitted(work.state, taskId, now),
      // Off-task visits ended the last session (BOARD-08).
      voided: sessionVoided(work.state, taskId),
      canAppeal: canAppeal(work.state, taskId, context, now),
      // The task that took the place of a failed one (VER-12).
      replacedBy:
        work.state.tasks.find((t) => t.originTaskId === taskId && t.status !== "cancelled")?.id ??
        null,
      session:
        open?.taskId === taskId
          ? {
              startedAt: open.startedAt,
              endsAt: sessionLapsesAt(open, task),
              code: task.sessionCode,
              violations: open.violationCount,
            }
          : null,
      submission: item === null ? null : submissionView(task, item, work, now),
    };
  }

  const app = new Hono<{ Variables: AuthVariables }>().use("/:id/*", async (c, next) => {
    if (!z.uuid().safeParse(c.req.param("id")).success) return c.json({ error: "NOT_FOUND" }, 404);
    return next();
  });
  type Answer = { ok: true } | { ok: false; code: string };
  /** The task after an action, or why it was refused. */
  const answer = async (userId: string, taskId: string, result: Answer) => {
    if (!result.ok) return Response.json({ error: result.code }, { status: statusOf(result.code) });
    const task = await view(userId, taskId);
    return task === null
      ? Response.json({ error: "NOT_FOUND" }, { status: 404 })
      : Response.json({ task });
  };
  const body = async (c: { req: { json: () => Promise<unknown> } }) =>
    c.req.json().catch(() => undefined);

  return (
    app
      .get("/:id", async (c) => {
        const id = c.req.param("id");
        if (!z.uuid().safeParse(id).success) return c.json({ error: "NOT_FOUND" }, 404);
        return answer(c.get("userId"), id, { ok: true });
      })
      .post("/:id/start", async (c) => {
        const [userId, id] = [c.get("userId"), c.req.param("id")];
        return answer(userId, id, await startWork(deps, userId, id));
      })
      .post("/:id/upload", async (c) => {
        const parsed = UploadBody.safeParse(await body(c));
        if (!parsed.success) return c.json({ error: "INVALID_BODY" }, 400);
        const upload = await prepareUpload(
          deps,
          c.get("userId"),
          c.req.param("id"),
          parsed.data.type,
        );
        return upload.ok
          ? c.json(upload.value)
          : c.json({ error: upload.code }, statusOf(upload.code));
      })
      .post("/:id/submit", async (c) => {
        const parsed = SubmitBody.safeParse(await body(c));
        if (!parsed.success) return c.json({ error: "INVALID_BODY" }, 400);
        const [userId, id] = [c.get("userId"), c.req.param("id")];
        return answer(userId, id, await submitWork(deps, userId, id, parsed.data));
      })
      /** The page keeps this request open while the AI works; the cron does it otherwise. */
      .post("/:id/grade", async (c) => {
        const [userId, id] = [c.get("userId"), c.req.param("id")];
        const work = await deps.work.loadWork(userId);
        const task = work === null ? null : findTask(work.state, id);
        if (work === null || task === null) return c.json({ error: "NOT_FOUND" }, 404);
        if (task.status === "submitted") await gradeSubmission(deps, userId, id, task.attempts);
        else if (work.state.appeals.some((a) => a.taskId === id && a.result === null))
          await regrade(deps, userId, id, task.attempts);
        return answer(userId, id, { ok: true });
      })
      .post("/:id/quiz", async (c) => {
        const parsed = QuizBody.safeParse(await body(c));
        if (!parsed.success) return c.json({ error: "INVALID_BODY" }, 400);
        const { answer: given } = parsed.data;
        const quiz = await takeQuiz(deps, c.get("userId"), c.req.param("id"), given);
        return quiz.ok ? c.json(quiz.value) : c.json({ error: quiz.code }, statusOf(quiz.code));
      })
      .post("/:id/appeal", async (c) => {
        const [userId, id] = [c.get("userId"), c.req.param("id")];
        return answer(userId, id, await appealWork(deps, userId, id));
      })
  );
}
