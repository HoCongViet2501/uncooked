/** Placement test of onboarding step 4 (ONB-08, ONB-09). */
export const PLACEMENT = {
  /** The playbook's minutes also set the number of questions. */
  QUESTIONS_PER_MINUTE: 1,
  /**
   * Slack after the time limit. Browsers wake a hidden tab only about once a minute, so the
   * automatic hand-in can be that late.
   */
  GRACE_SECONDS: 90,
  /** Share of correct answers from which a level is reached. */
  INTERMEDIATE_RATIO: 0.4,
  ADVANCED_RATIO: 0.75,
  /** A topic below this share of correct answers is weak. */
  WEAK_RATIO: 0.6,
  /** A core LeetCode tag with fewer solved problems is weak (ONB-10). */
  WEAK_TAG_SOLVED: 10,
  MAX_WEAK_AREAS: 5,
} as const;

/** Solved problems from which a level is reached; every number must be met (ONB-10). */
export const LEETCODE_LEVELS = {
  INTERMEDIATE: { medium: 30, hard: 0 },
  ADVANCED: { medium: 150, hard: 20 },
} as const;
