/** Tunables of the nightly planner (rules-spec PLAN-06 to PLAN-12, decisions 2026-12-27). */
export const PLANNER = {
  /** Candidates offered to the model, across all task types. */
  OFFERS_MAX: 24,
  /** Days after the last pass until a solved problem comes back for review (PLAN-08). */
  REVIEW_INTERVALS_DAYS: [3, 7, 21],
  /** PLAN-09: how far back results count, and how many bad ones lower the difficulty. */
  RESULTS_DAYS: 7,
  BAD_RESULTS_TO_EASE: 2,
  /** PLAN-11: a day without a plan this close to its first window gets template tasks. */
  GUARD_LEAD_MIN: 10,
  /** PLAN-12: windows that started longer ago than this get no tasks from a late plan. */
  LATE_START_MIN: 15,
  /** A run that starts planning a day keeps other runs off it for this long. */
  CLAIM_MIN: 10,
  /**
   * Per cron run; a free Worker may make 50 subrequests in one (apps/api jobs.test.ts counts).
   * ROWS: contracts that are read, and written, in one request.
   */
  BATCH: { SETTLE: 3, GUARD: 2, PLAN: 2, APPLY: 15, ABANDON: 15, ROWS: 100 },
  /** JOB-03: a day that is settled later than this counts for nobody: the system was down. */
  LATE_SETTLE_H: 3,
  /** Time for the whole model chain of one plan; cron runs may last 15 minutes. */
  AI_BUDGET_MS: 240_000,
  /** Rows of a shared pool read for one user, and how old a row may be. */
  POOL_ROWS: 1000,
  POOL_MAX_AGE_DAYS: 14,
} as const;

/** What a repository or model needs before the app sends a user to it (decisions 2026-12-27). */
export const POOL_FILTERS = {
  REPO_MIN_STARS: 2000,
  REPO_MIN_AGE_DAYS: 180,
  REPO_MAX_IDLE_DAYS: 90,
  MODEL_MAX_PARAMETERS: 10_000_000_000,
} as const;
