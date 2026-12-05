// S3 runner: call a model N times for a DayPlan, validate, write JSONL, print a summary.
import { mkdirSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { APICallError, NoObjectGeneratedError, Output, generateText, type LanguageModel } from "ai";
import { requireEnv } from "../shared/env";
import { CONTEXT, POOL } from "./fixture";
import { PROMPT_VERSION, buildPrompt } from "./prompt";
import { DayPlan } from "./schema";
import { validateDayPlan } from "./validate";

const { values } = parseArgs({
  options: {
    provider: { type: "string", default: "google" },
    model: { type: "string" },
    runs: { type: "string", default: "20" },
    "delay-ms": { type: "string", default: "7000" },
    thinking: { type: "string" }, // google only: thinkingLevel, e.g. "minimal" | "low" | "high"
  },
});
const modelId = values.model;
if (!modelId) throw new Error("--model is required");
const provider = values.provider ?? "google";
const runs = Number(values.runs);
const delayMs = Number(values["delay-ms"]);

function model(): LanguageModel {
  if (provider === "google") return createGoogleGenerativeAI({ apiKey: requireEnv("GEMINI_API_KEY") })(modelId as string);
  if (provider === "openrouter") return createOpenRouter({ apiKey: requireEnv("OPENROUTER_API_KEY") })(modelId as string);
  throw new Error(`unknown provider ${provider}`);
}

type Row = {
  run: number;
  provider: string;
  model: string;
  promptVersion: string;
  ok: boolean;
  reason?: string;
  detail?: string;
  ms: number;
  inputTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
  thinking?: string;
  output?: unknown;
};

function reasonFromText(text: string | undefined): { reason: string; detail: string } {
  if (!text) return { reason: "schema", detail: "no text" };
  try {
    const result = validateDayPlan(JSON.parse(text), POOL, CONTEXT.tasksNeeded);
    return result.ok ? { reason: "schema", detail: "sdk rejected but validator accepted" } : { reason: result.reason, detail: result.detail };
  } catch {
    return { reason: "schema", detail: `invalid JSON: ${text.slice(0, 120)}` };
  }
}

const dir = join(import.meta.dirname, "results");
mkdirSync(dir, { recursive: true });
const file = join(dir, `${provider}-${modelId.replace(/[/:]/g, "_")}-${new Date().toISOString().replace(/[:.]/g, "-")}.jsonl`);
const { system, prompt } = buildPrompt(CONTEXT, POOL);
const rows: Row[] = [];
let consecutive429 = 0;

for (let run = 1; run <= runs; run++) {
  const started = performance.now();
  const row: Row = { run, provider, model: modelId, promptVersion: PROMPT_VERSION, ok: false, ms: 0, thinking: values.thinking };
  try {
    const providerOptions =
      provider === "google" && values.thinking ? { google: { thinkingConfig: { thinkingLevel: values.thinking } } } : undefined;
    const result = await generateText({
      model: model(),
      system,
      prompt,
      output: Output.object({ schema: DayPlan }),
      maxRetries: 0,
      providerOptions,
    });
    row.inputTokens = result.usage.inputTokens;
    row.outputTokens = result.usage.outputTokens;
    row.reasoningTokens = result.usage.outputTokenDetails?.reasoningTokens;
    row.output = result.output;
    const checked = validateDayPlan(result.output, POOL, CONTEXT.tasksNeeded);
    row.ok = checked.ok;
    if (!checked.ok) Object.assign(row, { reason: checked.reason, detail: checked.detail });
    consecutive429 = 0;
  } catch (err) {
    if (NoObjectGeneratedError.isInstance(err)) {
      Object.assign(row, reasonFromText(err.text));
      consecutive429 = 0;
    } else if (APICallError.isInstance(err) && err.statusCode === 429) {
      Object.assign(row, { reason: "rate_limit", detail: err.message.slice(0, 200) });
      consecutive429++;
    } else {
      const message = err instanceof Error ? err.message : String(err);
      const status = APICallError.isInstance(err) ? ` (HTTP ${err.statusCode})` : "";
      Object.assign(row, { reason: "other", detail: `${message.slice(0, 200)}${status}` });
      consecutive429 = 0;
    }
  }
  row.ms = Math.round(performance.now() - started);
  rows.push(row);
  appendFileSync(file, JSON.stringify(row) + "\n");
  console.log(`#${run} ${row.ok ? "OK " : "BAD"} ${row.ms}ms ${row.reason ?? ""} ${row.detail?.slice(0, 100) ?? ""}`);
  if (consecutive429 >= 2) {
    console.log(`Stopping: 2 consecutive 429. Successful requests before stop: ${rows.filter((r) => r.reason !== "rate_limit").length}`);
    break;
  }
  if (run < runs) await new Promise((resolve) => setTimeout(resolve, delayMs));
}

const ms = rows.filter((r) => r.reason !== "rate_limit").map((r) => r.ms).sort((a, b) => a - b);
const pct = (p: number) => ms[Math.min(ms.length - 1, Math.floor(p * ms.length))] ?? 0;
const reasons = rows.filter((r) => !r.ok).reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.reason ?? "?"]: (acc[r.reason ?? "?"] ?? 0) + 1 }), {});
const avg = (key: "inputTokens" | "outputTokens" | "reasoningTokens") => {
  const xs = rows.map((r) => r[key]).filter((x): x is number => typeof x === "number");
  return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0;
};
console.log(
  `\nSUMMARY ${provider}/${modelId}${values.thinking ? ` thinking=${values.thinking}` : ""}: valid ${rows.filter((r) => r.ok).length}/${rows.length}, failures ${JSON.stringify(reasons)}, p50 ${pct(0.5)}ms, p95 ${pct(0.95)}ms, avg tokens in ${avg("inputTokens")} out ${avg("outputTokens")} reasoning ${avg("reasoningTokens")}\nresults: ${file}`,
);
