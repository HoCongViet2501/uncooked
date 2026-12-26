import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { AI_MODELS } from "@repo/config";
import type { ChainModel } from "./generate";

export type AiKeys = { gemini?: string; openrouter?: string };

/** The fallback chain from config (plan §11), skipping providers whose key is not set. */
export function createModelChain(keys: AiKeys): ChainModel[] {
  const google = keys.gemini ? createGoogleGenerativeAI({ apiKey: keys.gemini }) : null;
  const openrouter = keys.openrouter ? createOpenRouter({ apiKey: keys.openrouter }) : null;
  const chain: ChainModel[] = [];
  for (const m of AI_MODELS) {
    if (m.provider === "google" && google) {
      chain.push({
        id: m.id,
        model: google(m.id),
        retries503: m.retries503,
        interactiveRetries503: m.interactiveRetries503,
        retriesOutput: m.retriesOutput,
        providerOptions: m.thinkingLevel
          ? { google: { thinkingConfig: { thinkingLevel: m.thinkingLevel } } }
          : undefined,
      });
    } else if (m.provider === "openrouter" && openrouter) {
      chain.push({
        id: m.id,
        model: openrouter(m.id),
        retries503: m.retries503,
        interactiveRetries503: m.interactiveRetries503,
        retriesOutput: m.retriesOutput,
      });
    }
  }
  return chain;
}
