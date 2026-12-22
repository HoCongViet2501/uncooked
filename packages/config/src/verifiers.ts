/** Verifiers whose failing verdicts can be appealed (APL-01, APL-03): the AI-graded ones. */
export const APPEALABLE_VERIFIERS: readonly string[] = ["ai_text", "ai_image", "ai_audio"];

/**
 * Verifiers that need no AI judgement. Every playbook task type has at least one (plan §10), so
 * no task rests on an AI verdict alone.
 */
export const AUTOMATIC_VERIFIERS: readonly string[] = [
  "leetcode_ac",
  "github_commit",
  "codeforces_ac",
  "quiz",
];

/** Defaults for verifier settings that a playbook may leave out (plan §10, §12). */
export const VERIFIER_DEFAULTS = {
  QUIZ_SECONDS_PER_QUESTION: 45,
  AI_TEXT_MAX_PASTE_CHARS: 40,
  GITHUB_MIN_CHANGED_LINES: 10,
  /** The handwritten session code is a hard gate checked before rubric grading. */
  AI_IMAGE_REQUIRE_SESSION_CODE: true,
} as const;
