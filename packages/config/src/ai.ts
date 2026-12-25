/**
 * Models tried in order by packages/ai (plan §11, spikes S3). Change ids here, never in code.
 * Gemini 3.x needs thinkingLevel "low" ("minimal" is rejected, the default is too slow).
 */
export const AI_MODELS = [
  { provider: "google", id: "gemini-3.8-flash", retries503: 2, thinkingLevel: "low" },
  { provider: "google", id: "gemini-3.5-flash-lite", retries503: 0, thinkingLevel: null },
  {
    provider: "openrouter",
    id: "nvidia/nemotron-3.5-super-vl:free",
    retries503: 0,
    thinkingLevel: null,
  },
] as const;

export type AiModelConfig = (typeof AI_MODELS)[number];
