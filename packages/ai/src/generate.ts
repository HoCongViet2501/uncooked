import type { Locale } from "@repo/config";
import { APICallError, generateText, type LanguageModel, Output } from "ai";
import type { z } from "zod";

/** One model of the fallback chain (plan §11). */
export type ChainModel = {
  id: string;
  model: LanguageModel;
  /** Extra attempts on HTTP 503, which Gemini returns in bursts (S3). */
  retries503: number;
  providerOptions?: Parameters<typeof generateText>[0]["providerOptions"];
};

export type Attempt = {
  model: string;
  reason: "unavailable" | "rate_limit" | "invalid_output" | "language" | "error";
};

/** Every model failed; callers decide the fallback (an error for onboarding, a template task in M8). */
export class AiUnavailableError extends Error {
  constructor(readonly attempts: Attempt[]) {
    super(
      `All AI models failed: ${attempts.map((a) => `${a.model}:${a.reason}`).join(", ") || "none configured"}`,
    );
  }
}

export type StructuredRequest<T> = {
  chain: ChainModel[];
  schema: z.ZodType<T>;
  system: string;
  prompt: string;
  /** Output language; Vietnamese output must carry diacritics (S3 found Flash-Lite dropping them). */
  locale: Locale;
  promptVersion: string;
  sleep?: (ms: number) => Promise<void>;
};

export type StructuredResult<T> = { value: T; model: string; promptVersion: string };

const VIETNAMESE_MARKS = /[ăâđêôơưàáạảãằắặẳẵầấậẩẫèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/iu;
const BACKOFF_MS = 1500;

function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (typeof value === "object" && value !== null) return Object.values(value).flatMap(strings);
  return [];
}

/** True if the output reads as Vietnamese with diacritics (any field long enough to judge). */
export function looksVietnamese(value: unknown): boolean {
  const text = strings(value).join(" ");
  return text.trim().length === 0 || VIETNAMESE_MARKS.test(text);
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Architecture rule 5: try each model in order; validate with Zod (and the language check);
 * retry 503 with backoff on models that allow it; never return unvalidated output.
 */
export async function generateStructured<T>(
  req: StructuredRequest<T>,
): Promise<StructuredResult<T>> {
  const attempts: Attempt[] = [];
  const sleep = req.sleep ?? defaultSleep;
  for (const entry of req.chain) {
    for (let attempt = 0; attempt <= entry.retries503; attempt++) {
      try {
        const result = await generateText({
          model: entry.model,
          system: req.system,
          prompt: req.prompt,
          output: Output.object({ schema: req.schema }),
          maxRetries: 0,
          providerOptions: entry.providerOptions,
        });
        const parsed = req.schema.safeParse(result.output);
        if (!parsed.success) {
          attempts.push({ model: entry.id, reason: "invalid_output" });
        } else if (req.locale === "vi" && !looksVietnamese(parsed.data)) {
          attempts.push({ model: entry.id, reason: "language" });
        } else {
          return { value: parsed.data, model: entry.id, promptVersion: req.promptVersion };
        }
        break;
      } catch (error) {
        const status = APICallError.isInstance(error) ? error.statusCode : undefined;
        if (status === 503 && attempt < entry.retries503) {
          await sleep(BACKOFF_MS * (attempt + 1));
          continue;
        }
        attempts.push({
          model: entry.id,
          reason:
            status === 503
              ? "unavailable"
              : status === 429
                ? "rate_limit"
                : error instanceof Error && error.name.includes("NoObjectGenerated")
                  ? "invalid_output"
                  : "error",
        });
        break;
      }
    }
  }
  throw new AiUnavailableError(attempts);
}
