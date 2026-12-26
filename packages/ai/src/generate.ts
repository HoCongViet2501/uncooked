import {
  AI_CALL_TIMEOUT_MS,
  AI_INTERACTIVE_BUDGET_MS,
  AI_INTERACTIVE_TIMEOUT_MS,
  type AiMode,
  type Locale,
} from "@repo/config";
import { APICallError, generateText, jsonSchema, type LanguageModel, Output } from "ai";
import type { z } from "zod";
import { wireSchema } from "./wire-schema";

/** One model of the fallback chain (plan §11). */
export type ChainModel = {
  id: string;
  model: LanguageModel;
  /** Extra attempts on HTTP 503, which Gemini returns in bursts (S3). */
  retries503: number;
  /** Extra attempts when the answer fails the schema or the language check (default 0). */
  retriesOutput?: number;
  /** Own limit per call, if below the limit of the request. */
  timeoutMs?: number;
  providerOptions?: Parameters<typeof generateText>[0]["providerOptions"];
};

export type Attempt = {
  model: string;
  reason:
    | "unavailable"
    | "rate_limit"
    | "invalid_output"
    | "language"
    | "timeout"
    /** A filter stopped the model because of the content. */
    | "filtered"
    | "error";
  /** HTTP status behind an "error", e.g. 400 for a refused schema. */
  status?: number;
};

const HTTP_BAD_REQUEST = 400;

/** Every model failed; callers decide the fallback (an error for onboarding, a template task in M8). */
export class AiUnavailableError extends Error {
  constructor(readonly attempts: Attempt[]) {
    super(
      `All AI models failed: ${attempts.map((a) => `${a.model}:${a.reason}`).join(", ") || "none configured"}`,
    );
  }

  /**
   * Whether the models refused what they were given instead of being out of reach (VER-08):
   * "content" for a filter; "request" for HTTP 400, which a broken photo causes, but a wrong key
   * too. Null if one of them could read it, however bad its answer was. A model that was busy,
   * down or too slow says nothing about the content.
   */
  get refusal(): "content" | "request" | null {
    if (this.attempts.some((a) => a.reason === "invalid_output" || a.reason === "language"))
      return null;
    if (this.attempts.some((a) => a.status === HTTP_BAD_REQUEST)) return "request";
    return this.attempts.some((a) => a.reason === "filtered") ? "content" : null;
  }
}

export type StructuredRequest<T> = {
  chain: ChainModel[];
  schema: z.ZodType<T>;
  system: string;
  prompt: string;
  /** Photos that belong to the prompt. */
  images?: { data: Uint8Array; mediaType: string }[];
  /** Output language; Vietnamese output must carry diacritics (S3 found Flash-Lite dropping them). */
  locale: Locale;
  /** Share of text fields that must carry diacritics when locale is "vi" (default: all). */
  vietnameseShare?: number;
  /** The part of the output to judge, if other parts may be formulas or code (default: all). */
  languageFields?: (value: T) => unknown;
  promptVersion: string;
  sleep?: (ms: number) => Promise<void>;
  /**
   * "interactive": the user is waiting (onboarding): shorter per-call timeout and a total budget for
   * the whole chain. "batch" (default): nightly planning can wait longer.
   */
  mode?: AiMode;
  /** Per-call limit; a model that has not answered by then is skipped. */
  timeoutMs?: number;
  /** Total time for the whole chain; later calls get only what is left. Interactive default applies. */
  budgetMs?: number;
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

/** Words worth judging: letters only, so numbers, dates and percentages are ignored. */
const WORDS = /\p{L}+/gu;
/** A field with at least this many words must carry diacritics; shorter ones may be names/terms. */
const MIN_WORDS_TO_JUDGE = 3;

/**
 * True if every text field long enough to judge reads as Vietnamese with diacritics. S3 found
 * Flash-Lite dropping marks in whole fields, so one marked character elsewhere is not enough.
 * Lists that may hold English terms (outlines, roadmaps) pass a lower share of marked fields.
 */
export function looksVietnamese(value: unknown, minShare = 1): boolean {
  const judged = strings(value).filter(
    (field) => (field.match(WORDS) ?? []).length >= MIN_WORDS_TO_JUDGE,
  );
  const marked = judged.filter((field) => VIETNAMESE_MARKS.test(field));
  return marked.length >= judged.length * minShare;
}

const CHUNK = 0x8000;

/** Encoded here, or the SDK would do it again for every model it tries. */
function base64(data: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < data.length; i += CHUNK)
    binary += String.fromCharCode(...data.subarray(i, i + CHUNK));
  return btoa(binary);
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function failureReason(error: unknown, aborted: boolean): Attempt["reason"] {
  if (aborted) return "timeout";
  const status = APICallError.isInstance(error) ? error.statusCode : undefined;
  if (status === 503) return "unavailable";
  if (status === 429) return "rate_limit";
  if (error instanceof Error && /No(Object|Output)Generated/.test(error.name))
    return "invalid_output";
  return "error";
}

/**
 * Architecture rule 5: try each model in order; validate with Zod (and the language check);
 * retry 503 (with backoff) and unusable output where allowed; cap every call with a timeout; never return unvalidated
 * output.
 */
export async function generateStructured<T>(
  req: StructuredRequest<T>,
): Promise<StructuredResult<T>> {
  const attempts: Attempt[] = [];
  // Not validated by the SDK: safeParse below checks the answer against the full schema.
  const output = Output.object({ schema: jsonSchema<unknown>(wireSchema(req.schema)) });
  const images = (req.images ?? []).map(({ data, mediaType }) => ({
    type: "file" as const,
    data: base64(data),
    mediaType,
  }));
  const content = [{ type: "text" as const, text: req.prompt }, ...images];
  const sleep = req.sleep ?? defaultSleep;
  const interactive = req.mode === "interactive";
  const timeoutMs = req.timeoutMs ?? (interactive ? AI_INTERACTIVE_TIMEOUT_MS : AI_CALL_TIMEOUT_MS);
  const budgetMs = req.budgetMs ?? (interactive ? AI_INTERACTIVE_BUDGET_MS : undefined);
  const deadline = budgetMs === undefined ? undefined : Date.now() + budgetMs;
  for (const entry of req.chain) {
    if (deadline !== undefined && Date.now() >= deadline) {
      attempts.push({ model: entry.id, reason: "timeout" });
      continue;
    }
    const callMs = Math.min(timeoutMs, entry.timeoutMs ?? timeoutMs);
    let left503 = entry.retries503;
    let leftOutput = entry.retriesOutput ?? 0;
    let backoffMs = BACKOFF_MS;
    let again = true;
    while (again) {
      again = false;
      const controller = new AbortController();
      const limit = deadline === undefined ? callMs : Math.min(callMs, deadline - Date.now());
      const timer = setTimeout(() => controller.abort(), Math.max(0, limit));
      let filtered = false;
      try {
        const result = await generateText({
          model: entry.model,
          system: req.system,
          messages: [{ role: "user", content }],
          output,
          maxRetries: 0,
          abortSignal: controller.signal,
          providerOptions: entry.providerOptions,
        });
        filtered = result.finishReason === "content-filter";
        const parsed = req.schema.safeParse(result.output);
        if (
          parsed.success &&
          (req.locale !== "vi" ||
            looksVietnamese(req.languageFields?.(parsed.data) ?? parsed.data, req.vietnameseShare))
        ) {
          req.onResult?.({ model: entry.id, attempts });
          return { value: parsed.data, model: entry.id, promptVersion: req.promptVersion };
        }
        attempts.push({ model: entry.id, reason: parsed.success ? "language" : "invalid_output" });
        again = leftOutput-- > 0;
      } catch (error) {
        const reason = filtered ? "filtered" : failureReason(error, controller.signal.aborted);
        const status = APICallError.isInstance(error) ? error.statusCode : undefined;
        attempts.push({
          model: entry.id,
          reason,
          ...(reason === "error" && status !== undefined ? { status } : {}),
        });
        if (reason === "invalid_output") again = leftOutput-- > 0;
        if (reason === "unavailable" && left503-- > 0) {
          await sleep(backoffMs);
          backoffMs += BACKOFF_MS;
          again = true;
        }
      } finally {
        clearTimeout(timer);
      }
    }
  }
  throw new AiUnavailableError(attempts);
}
