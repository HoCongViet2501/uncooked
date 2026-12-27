/**
 * Models packages/ai may call (plan §11, measured in S3 and on 2026-12-26). Change ids here, never
 * in code. Gemini Flash models need thinkingLevel "low" ("minimal" is rejected, the default is slow).
 * retries503: extra tries on HTTP 503, which Gemini returns in bursts.
 * retriesOutput: extra tries when the answer fails the schema or the language check.
 */
export type AiModelConfig = {
  provider: "google" | "openrouter";
  id: string;
  retries503: number;
  retriesOutput: number;
  thinkingLevel: "low" | null;
  /** Own limit per call, below the limit of the step. */
  timeoutMs?: number;
};

const HELIUM: AiModelConfig = {
  provider: "google",
  id: "gemini-helium",
  retries503: 0,
  retriesOutput: 0,
  thinkingLevel: "low",
};
const FLASH_LITE_3_1: AiModelConfig = {
  provider: "google",
  id: "gemini-3.1-flash-lite",
  retries503: 1,
  retriesOutput: 1,
  thinkingLevel: null,
};
/** Sometimes drops Vietnamese diacritics, so it gets a second try. */
const FLASH_LITE_3_5: AiModelConfig = {
  provider: "google",
  id: "gemini-3.5-flash-lite",
  retries503: 2,
  retriesOutput: 1,
  thinkingLevel: null,
};
const OPENROUTER: AiModelConfig = {
  provider: "openrouter",
  id: "nvidia/nemotron-3.5-super-vl:free",
  retries503: 0,
  retriesOutput: 0,
  thinkingLevel: null,
};

/**
 * Order per kind of call. "interactive": the user waits, so the fast models go first and Helium,
 * which writes best but is often overloaded, gets a short limit; 3.1 Flash-Lite sometimes hangs on
 * roadmaps. "batch": nobody waits, so the strongest models go first.
 */
export const AI_CHAINS = {
  interactive: [
    { ...HELIUM, timeoutMs: 10_000 },
    { ...FLASH_LITE_3_1, timeoutMs: 12_000 },
    FLASH_LITE_3_5,
    OPENROUTER,
  ],
  batch: [
    {
      provider: "google",
      id: "gemini-3.8-flash",
      retries503: 2,
      retriesOutput: 0,
      thinkingLevel: "low",
    },
    {
      provider: "google",
      id: "gemini-3.6-flash",
      retries503: 1,
      retriesOutput: 0,
      thinkingLevel: "low",
    },
    HELIUM,
    FLASH_LITE_3_1,
    FLASH_LITE_3_5,
    OPENROUTER,
  ],
} satisfies Record<string, AiModelConfig[]>;

export type AiMode = keyof typeof AI_CHAINS;

/** Per-call limit; a model that has not answered by then is skipped (Flash p95 was 54 s in S3). */
export const AI_CALL_TIMEOUT_MS = 45_000;

/** Calls a user waits on (onboarding) get a shorter limit. */
export const AI_INTERACTIVE_TIMEOUT_MS = 20_000;

/** Reading an uploaded document takes longer than a short answer, but the user still waits. */
export const AI_DOCUMENT_TIMEOUT_MS = 25_000;
export const AI_DOCUMENT_BUDGET_MS = 60_000;

/** Total time a user waits on one interactive AI step, across the whole fallback chain. */
export const AI_INTERACTIVE_BUDGET_MS = 30_000;

/** ONB-18: AI calls a user may cause in onboarding on one day (UTC). The free quota is shared. */
export const ONBOARDING_CALLS_PER_DAY = 30;
