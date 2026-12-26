/** Limits for uploaded study material (plan §17). The storage bucket repeats MAX_BYTES (pgTAP). */
export const MATERIAL_LIMITS = {
  MAX_BYTES: 10 * 1024 * 1024,
  MAX_PAGES: 600,
  MAX_PER_DRAFT: 5,
  /** Sites the user lists as part of a material; open during its tasks (ENF-16). */
  MAX_DOMAINS: 5,
  /** Fewer letters than this in a whole file means a scan without a text layer. */
  MIN_TEXT_LETTERS: 50,
  /** Characters of condensed text sent to the AI. */
  PROMPT_CHARS: 60_000,
} as const;

/** Limit for one call to an outside API (LeetCode, GitHub) while the user waits. */
export const EXTERNAL_API_TIMEOUT_MS = 10_000;
