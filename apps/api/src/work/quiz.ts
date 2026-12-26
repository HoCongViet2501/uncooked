import { answerQuiz, quizTurn, scoreQuiz } from "@repo/core";
import type { WorkDeps } from "./deps";
import { decide } from "./grade";
import { runOf } from "./quiz-run";
import { quizOf } from "./quiz-writer";
import { findTask } from "./state";

const err = <C extends string>(code: C) => ({ ok: false as const, code });

export type QuizAnswer = { question: number; option: number };
export type QuizView =
  | { finished: true; correct: number; total: number; passed: boolean }
  | {
      finished: false;
      index: number;
      total: number;
      question: string;
      options: string[];
      secondsLeft: number;
    };

/**
 * Answers the open question, if there is an answer, and returns the next one with a running clock
 * (VER-06). The answers of the quiz stay here (rule 6).
 */
export async function takeQuiz(
  deps: WorkDeps,
  userId: string,
  taskId: string,
  answer: QuizAnswer | null,
) {
  const work = await deps.work.loadWork(userId);
  if (work === null) return err("NO_CONTRACT");
  const task = findTask(work.state, taskId);
  if (task === null) return err("NOT_FOUND");
  if (task.status !== "submitted") return err("NO_QUIZ");
  const item = await deps.work.loadSubmission(userId, taskId, task.attempts);
  if (item === null || quizOf(item.verify) === undefined || item.results.quiz)
    return err("NO_QUIZ");
  const taken = runOf(item);
  if (taken === null || item.quiz === null) return err("QUIZ_NOT_READY");

  const now = deps.now();
  let { run } = taken;
  if (answer !== null) {
    const answered = answerQuiz(run, answer, now);
    if (answered.ok) run = answered.value;
    // After the window the result is shown instead of an error.
    else if (answered.code === "QUESTION_CLOSED") return answered;
  }
  const turn = quizTurn(run, now);
  const { quiz } = item;
  const score =
    turn.question === null ? scoreQuiz(turn.run.responses, quiz.answers, taken.minCorrect) : null;
  if (turn.run !== taken.run && quiz.passed === null) {
    const stored = await deps.work.saveQuiz(quiz.id, quiz.revision, {
      responses: turn.run.responses,
      questionStartedAt: turn.run.questionStartedAt,
      score: score?.correct ?? null,
      passed: score?.passed ?? null,
    });
    if (!stored) return err("QUESTION_CLOSED");
  }
  const total = quiz.items.length;
  if (score !== null) {
    await decide(deps, userId, taskId, task.attempts);
    return { ok: true as const, value: { finished: true, total, ...score } satisfies QuizView };
  }
  const index = turn.question?.index ?? 0;
  const { question = "", options = [] } = quiz.items[index] ?? {};
  const secondsLeft = turn.question?.secondsLeft ?? 0;
  return {
    ok: true as const,
    value: { finished: false, index, total, question, options, secondsLeft } satisfies QuizView,
  };
}
