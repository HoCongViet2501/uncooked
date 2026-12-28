import { type Instant, type QuizRun, quizTurn, quizWindowEnd, scoreQuiz } from "@repo/core";
import { quizOf } from "./quiz-writer";
import type { SubmissionItem } from "./state";

/** A stored quiz as core sees it; null if the submission has none. */
export function runOf(item: SubmissionItem): { run: QuizRun; minCorrect: number } | null {
  const method = quizOf(item.verify);
  if (method === undefined || item.quiz === null) return null;
  const { answers, responses, questionStartedAt, createdAt } = item.quiz;
  return {
    minCorrect: method.minCorrect,
    run: {
      total: answers.length,
      seconds: method.secondsPerQuestion,
      endsAt: quizWindowEnd(item.submittedAt, createdAt),
      responses,
      questionStartedAt,
    },
  };
}

/** The score of a quiz that is over, also one whose window just closed (VER-06); else null. */
export function closedQuiz(
  item: SubmissionItem,
  now: Instant,
): { correct: number; passed: boolean } | null {
  const taken = runOf(item);
  if (taken === null || item.quiz === null) return null;
  const { run, question } = quizTurn(taken.run, now);
  return question === null ? scoreQuiz(run.responses, item.quiz.answers, taken.minCorrect) : null;
}
