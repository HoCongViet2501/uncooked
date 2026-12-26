/** Rules-spec §27. */
export const REPORT = {
  /** Contracts per hourly run; they are read in one request and stored in another. */
  BATCH: 50,
  /** How far back the speed looks (REP-04). */
  SPEED_DAYS: 14,
  /** A goal further away than this gets no date (REP-06). */
  FORECAST_MAX_DAYS: 3650,
  /** Weeks on the page (REP-08). */
  HISTORY: 12,
} as const;
