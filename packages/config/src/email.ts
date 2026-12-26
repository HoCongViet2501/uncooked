/** Rules-spec §26. */
export const EMAIL = {
  /** Per hourly run: one subrequest each (apps/api hourly.test.ts counts). */
  BATCH: 10,
  /** A mail that was tried less than this ago is left alone: another run may be at it. */
  RETRY_MIN: 30,
  /** Older mail is not sent any more. Less than the 24 hours the provider remembers a key (OUT-10). */
  MAX_AGE_H: 23,
  TIMEOUT_MS: 10_000,
} as const;
