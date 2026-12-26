/**
 * Models tried in order by packages/ai (plan §11, spikes S3). Change ids here, never in code.
 * Flash-Lite answers in 1–3 s but sometimes drops Vietnamese diacritics, so it gets a second try.
 * Its short 503 bursts get two more tries even while a user waits; Flash is too slow for that.
 * Gemini 3.x needs thinkingLevel "low" ("minimal" is rejected, the default is too slow).
 */
export const AI_MODELS = [
  {
    provider: "google",
    id: "gemini-3.8-flash",
    retries503: 2,
    interactiveRetries503: 0,
    retriesOutput: 0,
    thinkingLevel: "low",
  },
  {
    provider: "google",
    id: "gemini-3.5-flash-lite",
    retries503: 0,
    interactiveRetries503: 2,
    retriesOutput: 1,
    thinkingLevel: null,
  },
  {
    provider: "openrouter",
    id: "nvidia/nemotron-3.5-super-vl:free",
    retries503: 0,
    interactiveRetries503: 0,
    retriesOutput: 0,
    thinkingLevel: null,
  },
] as const;

export type AiModelConfig = (typeof AI_MODELS)[number];

/** Per-call limit; a model that has not answered by then is skipped (Flash p95 was 54 s in S3). */
export const AI_CALL_TIMEOUT_MS = 45_000;

/** Calls a user waits on (onboarding): a shorter limit and no 503 retries, so Flash-Lite answers fast. */
export const AI_INTERACTIVE_TIMEOUT_MS = 20_000;

/** Reading an uploaded document takes longer than a short answer, but the user still waits. */
export const AI_DOCUMENT_TIMEOUT_MS = 25_000;
export const AI_DOCUMENT_BUDGET_MS = 60_000;

/** Total time a user waits on one interactive AI step, across the whole fallback chain. */
export const AI_INTERACTIVE_BUDGET_MS = 30_000;
