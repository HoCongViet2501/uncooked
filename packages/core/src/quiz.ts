import { GRADING, RULES } from "@repo/config";
import { err, ok, type Result } from "./result";
import { addMillis, addMinutes, isBefore, toMillis } from "./time";
import type { Instant } from "./types";

const MS = 1000;

/** A quiz being taken (VER-06). The server keeps it; the client only sees the open question. */
export type QuizRun = {
  total: number;
  seconds: number;
  /** The whole quiz closes here. */
  endsAt: Instant;
  /** One entry per closed question; null is a question without an answer in time. */
  responses: (number | null)[];
  /** When the open question was shown; null if the next one was not shown yet. */
  questionStartedAt: Instant | null;
};

/**
 * The window counts from handing in, or from the moment the quiz was ready if that is later. It
 * ends while settlement still waits (SETTLE-07), unless the quiz was ready too late for that.
 */
export function quizWindowEnd(submittedAt: Instant, readyAt: Instant): Instant {
  const from = isBefore(submittedAt, readyAt) ? readyAt : submittedAt;
  const end = addMinutes(from, GRADING.QUIZ_WINDOW_MIN);
  const settles = addMinutes(submittedAt, RULES.SETTLE_PENDING_GRACE_MIN);
  const inTime = !isBefore(addMinutes(submittedAt, GRADING.GIVE_UP_MIN), readyAt);
  return inTime && isBefore(settles, end) ? settles : end;
}

const closes = (startedAt: Instant, seconds: number): Instant =>
  addMillis(startedAt, (seconds + GRADING.QUIZ_GRACE_SECONDS) * MS);

/** Fills in what time has decided: a question that ran out, or all of them after the window. */
function settled(run: QuizRun, now: Instant): QuizRun {
  if (run.responses.length < run.total && !isBefore(now, run.endsAt)) {
    const missing = Array<null>(run.total - run.responses.length).fill(null);
    return { ...run, responses: [...run.responses, ...missing], questionStartedAt: null };
  }
  if (
    run.questionStartedAt !== null &&
    !isBefore(now, closes(run.questionStartedAt, run.seconds))
  ) {
    return { ...run, responses: [...run.responses, null], questionStartedAt: null };
  }
  return run;
}

/** The question to show now, starting its clock if it is new; null when the quiz is over. */
export function quizTurn(
  before: QuizRun,
  now: Instant,
): { run: QuizRun; question: { index: number; secondsLeft: number } | null } {
  const run = settled(before, now);
  if (run.responses.length >= run.total) return { run, question: null };
  const startedAt = run.questionStartedAt ?? now;
  const until = Math.min(toMillis(startedAt) + run.seconds * MS, toMillis(run.endsAt));
  const secondsLeft = Math.max(0, Math.ceil((until - toMillis(now)) / MS));
  return {
    run: run.questionStartedAt === null ? { ...run, questionStartedAt: startedAt } : run,
    question: { index: run.responses.length, secondsLeft },
  };
}

/** Answers the open question. A late answer is stored as no answer. */
export function answerQuiz(
  run: QuizRun,
  answer: { question: number; option: number },
  now: Instant,
): Result<QuizRun, "QUIZ_CLOSED" | "QUESTION_CLOSED"> {
  if (!isBefore(now, run.endsAt)) return err("QUIZ_CLOSED");
  if (run.questionStartedAt === null || answer.question !== run.responses.length)
    return err("QUESTION_CLOSED");
  const late = !isBefore(now, closes(run.questionStartedAt, run.seconds));
  return ok({
    ...run,
    responses: [...run.responses, late ? null : answer.option],
    questionStartedAt: null,
  });
}

export function scoreQuiz(
  responses: (number | null)[],
  answers: number[],
  minCorrect: number,
): { correct: number; passed: boolean } {
  const correct = answers.filter((a, i) => responses[i] === a).length;
  return { correct, passed: correct >= minCorrect };
}
