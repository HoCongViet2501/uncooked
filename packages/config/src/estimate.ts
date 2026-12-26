/** Limits of the AI's estimate of the hours a goal needs (ONB-12). */
export const ESTIMATE_LIMITS = {
  MAX_HOURS: 5_000,
  /** A wider range says nothing about whether the plan works. */
  MAX_SPREAD: 3,
  MAX_WHY: 300,
} as const;
