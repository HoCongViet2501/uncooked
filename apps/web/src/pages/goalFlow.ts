import { GOAL_LIMITS } from "@repo/config";

export type QA = { question: string; answer: string };

/**
 * The next /onboarding/goal request: earlier rounds' answers plus this round's (empty if
 * skipped). `round` counts the answered rounds it carries (ONB-02).
 */
export function nextGoalRequest(input: {
  text: string;
  history: QA[];
  questions: string[];
  answers: string[];
  round: number;
}): { text: string; answers: QA[]; round: number } {
  const current = input.questions.map((question, i) => ({
    question,
    answer: input.answers[i] ?? "",
  }));
  return {
    text: input.text,
    answers: [...input.history, ...current],
    round: input.round + (input.questions.length > 0 ? 1 : 0),
  };
}

/** Assumptions typed one per line, and whether the API accepts them (GOAL_LIMITS). */
export function assumptionLines(text: string): { lines: string[]; ok: boolean } {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const ok =
    lines.length <= GOAL_LIMITS.ASSUMPTIONS &&
    lines.every((line) => line.length <= GOAL_LIMITS.ASSUMPTION);
  return { lines, ok };
}
