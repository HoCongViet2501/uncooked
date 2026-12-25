import { AI_CALL_TIMEOUT_MS, AI_INTERACTIVE_TIMEOUT_MS, type Locale } from "@repo/config";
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
  reason: "unavailable" | "rate_limit" | "invalid_output" | "language" | "timeout" | "error";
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
  /** Per-call limit; a model that has not answered by then is skipped. Defaults to AI_CALL_TIMEOUT_MS. */
  /**
   * "interactive": the user is waiting (onboarding): shorter timeout, no 503 retries.
   * "batch" (default): nightly planning can wait longer.
   */
  mode?: "interactive" | "batch";
  timeoutMs?: number;
  /** Observability hook: which model answered and what failed before it. */
  onResult?: (info: { model: string; attempts: Attempt[] }) => void;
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

/** True if the output reads as Vietnamese with diacritics (or has no text to judge). */
export function looksVietnamese(value: unknown): boolean {
  const text = strings(value).join(" ");
  return text.trim().length === 0 || VIETNAMESE_MARKS.test(text);
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function failureReason(error: unknown, aborted: boolean): Attempt["reason"] {
  if (aborted) return "timeout";
  const status = APICallError.isInstance(error) ? error.statusCode : undefined;
  if (status === 503) return "unavailable";
  if (status === 429) return "rate_limit";
  if (error instanceof Error && error.name.includes("NoObjectGenerated")) return "invalid_output";
  return "error";
}

/**
 * Architecture rule 5: try each model in order; validate with Zod (and the language check);
 * retry 503 with backoff where allowed; cap every call with a timeout; never return unvalidated
 * output.
 */
export async function generateStructured<T>(
  req: StructuredRequest<T>,
): Promise<StructuredResult<T>> {
  const attempts: Attempt[] = [];
  const sleep = req.sleep ?? defaultSleep;
  const interactive = req.mode === "interactive";
  const timeoutMs = req.timeoutMs ?? (interactive ? AI_INTERACTIVE_TIMEOUT_MS : AI_CALL_TIMEOUT_MS);
  for (const entry of req.chain) {
    const retries = interactive ? 0 : entry.retries503;
    for (let attempt = 0; attempt <= retries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const result = await generateText({
          model: entry.model,
          system: req.system,
          prompt: req.prompt,
          output: Output.object({ schema: req.schema }),
          maxRetries: 0,
          abortSignal: controller.signal,
          providerOptions: entry.providerOptions,
        });
        const parsed = req.schema.safeParse(result.output);
        if (!parsed.success) {
          attempts.push({ model: entry.id, reason: "invalid_output" });
        } else if (req.locale === "vi" && !looksVietnamese(parsed.data)) {
          attempts.push({ model: entry.id, reason: "language" });
        } else {
          req.onResult?.({ model: entry.id, attempts });
          return { value: parsed.data, model: entry.id, promptVersion: req.promptVersion };
        }
        break;
      } catch (error) {
        const reason = failureReason(error, controller.signal.aborted);
        if (reason === "unavailable" && attempt < retries) {
          await sleep(BACKOFF_MS * (attempt + 1));
          continue;
        }
        attempts.push({ model: entry.id, reason });
        break;
      } finally {
        clearTimeout(timer);
      }
    }
  }
  throw new AiUnavailableError(attempts);
}
