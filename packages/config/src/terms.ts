/** Limits of editing a signed contract (rules-spec §25). */
export const TERMS = {
  TASKS_PER_HOUR_MIN: 0.5,
  TASKS_PER_HOUR_MAX: 4,
  TASKS_PER_HOUR_STEP: 0.5,
  BUDGET_MAX_MIN: 240,
  /** TERM-07: records of changes per 24 hours; every sync of a browser reads them all. */
  CHANGES_PER_DAY: 20,
  /** Sites in one list: the user's own and those of every preset. */
  MAX_SITES: 200,
} as const;
