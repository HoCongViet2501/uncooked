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

/** Handing in and grading (rules-spec §20, decisions 2026-12-27). */
export const GRADING = {
  /** VER-08: a verifier the AI cannot serve this long after handing in is skipped. */
  GIVE_UP_MIN: 10,
  /** VER-06: the whole quiz closes this long after it could be taken. */
  QUIZ_WINDOW_MIN: 10,
  /** Added to the time of each question for a slow connection. */
  QUIZ_GRACE_SECONDS: 5,
  /** VER-04: letters and digits that cannot be mixed up in handwriting. */
  SESSION_CODE_CHARS: "ACDEFGHJKMNPQRTUVWXY34679",
  SESSION_CODE_LENGTH: 4,
  /** A photo is sent on as base64, and a free Worker has about 10 ms of CPU per request. */
  IMAGE_MAX_BYTES: 300 * 1024,
  /** Upload addresses per task (VER-14). */
  UPLOADS_MAX: 10,
  IMAGE_TYPES: ["image/jpeg", "image/png", "image/webp"],
  TEXT_MAX_CHARS: 12_000,
  /** VER-10: words of an explanation that replaces the LeetCode check. */
  FALLBACK_MIN_WORDS: 80,
  FEEDBACK_CHARS: 240,
  /** Characters of a commit diff kept with a submission and shown to the quiz writer. */
  DIFF_CHARS: 6000,
  /** Commits looked at per submission; each one is a request to GitHub. */
  COMMITS_MAX: 10,
  /** One run holds a submission or appeal for this long, then another may take it. */
  CLAIM_MIN: 3,
  /** After a failed AI call: the next cron run, or for an appeal a little later. */
  RETRY_MIN: 4,
  APPEAL_RETRY_MIN: 15,
  /** VER-13: submissions per user in 24 hours. */
  ATTEMPTS_PER_DAY: 30,
  /** VER-14: between two looks at LeetCode or GitHub for the same task. */
  EVIDENCE_WAIT_S: 20,
  /** VER-14: how long one start may write a quiz before another may. */
  QUIZ_CLAIM_S: 60,
  /**
   * Per cron run; a free Worker may make 50 subrequests in one. An item that calls the AI needs up
   * to 17, one that is only closed about 7. The same run reads and writes late starts first: 2.
   */
  SWEEP_AI: 2,
  SWEEP_AI_BESIDE_CLOSING: 1,
  SWEEP_CLOSING: 3,
  /** The cron leaves fresh submissions to the page that is still open. */
  SWEEP_DELAY_MIN: 1,
} as const;
