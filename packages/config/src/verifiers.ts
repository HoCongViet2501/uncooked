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
  IMAGE_MAX_BYTES: 2 * 1024 * 1024,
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
  /** Per cron run; a free Worker may make 50 subrequests in one. */
  SWEEP_BATCH: 2,
  /** The cron leaves fresh submissions to the page that is still open. */
  SWEEP_DELAY_MIN: 1,
} as const;
