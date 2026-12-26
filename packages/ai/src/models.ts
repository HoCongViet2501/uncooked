import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { AI_CHAINS, type AiMode, type AiModelConfig } from "@repo/config";
import type { ChainModel } from "./generate";

export type AiKeys = { gemini?: string; openrouter?: string };

/**
 * The fallback chain from config (plan §11), skipping providers whose key is not set and the model
 * `except`, which graded first (APL-08).
 */
export function createModelChain(keys: AiKeys, mode: AiMode, except?: string): ChainModel[] {
  const google = keys.gemini ? createGoogleGenerativeAI({ apiKey: keys.gemini }) : null;
  const openrouter = keys.openrouter ? createOpenRouter({ apiKey: keys.openrouter }) : null;
  const configs: AiModelConfig[] = AI_CHAINS[mode];
  return configs.flatMap((m) => {
    if (m.id === except) return [];
    const model = m.provider === "google" ? google?.(m.id) : openrouter?.(m.id);
    if (!model) return [];
    return {
      id: m.id,
      model,
      retries503: m.retries503,
      retriesOutput: m.retriesOutput,
      timeoutMs: m.timeoutMs,
      providerOptions: m.thinkingLevel
        ? { google: { thinkingConfig: { thinkingLevel: m.thinkingLevel } } }
        : undefined,
    };
  });
}
