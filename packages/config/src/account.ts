/** Deleting an account and cleaning up its files (rules-spec §28). */
export const ACCOUNT = {
  /** The most files one request to Storage removes. */
  FILES_BATCH: 1000,
  /** Longer than a signed upload address lives (2 hours), so nothing in use is removed. */
  ORPHAN_AFTER_H: 24,
} as const;
