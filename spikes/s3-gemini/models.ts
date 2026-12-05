// Lists candidate models for S3: Gemini "flash" models and OpenRouter ":free" models with structured outputs.
import { z } from "zod";
import { requireEnv } from "../shared/env";

const GeminiModels = z.object({
  models: z.array(z.object({ name: z.string(), supportedGenerationMethods: z.array(z.string()).optional() })),
  nextPageToken: z.string().optional(),
});

const OpenRouterModels = z.object({
  data: z.array(z.object({ id: z.string(), supported_parameters: z.array(z.string()).nullish() })),
});

async function geminiFlash(): Promise<string[]> {
  const names: string[] = [];
  let pageToken = "";
  do {
    const url = `https://generativelanguage.googleapis.com/v1beta/models?pageSize=200${pageToken ? `&pageToken=${pageToken}` : ""}`;
    const res = await fetch(url, { headers: { "x-goog-api-key": requireEnv("GEMINI_API_KEY") } });
    if (!res.ok) throw new Error(`Gemini models HTTP ${res.status}`);
    const page = GeminiModels.parse(await res.json());
    for (const m of page.models) {
      if (m.name.includes("flash") && m.supportedGenerationMethods?.includes("generateContent")) names.push(m.name.replace("models/", ""));
    }
    pageToken = page.nextPageToken ?? "";
  } while (pageToken);
  return names;
}

async function openRouterFree(): Promise<string[]> {
  const res = await fetch("https://openrouter.ai/api/v1/models");
  if (!res.ok) throw new Error(`OpenRouter models HTTP ${res.status}`);
  return OpenRouterModels.parse(await res.json())
    .data.filter((m) => m.id.endsWith(":free") && m.supported_parameters?.includes("structured_outputs"))
    .map((m) => m.id);
}

console.log("Gemini flash:\n  " + (await geminiFlash()).join("\n  "));
console.log("OpenRouter :free with structured_outputs:\n  " + (await openRouterFree()).join("\n  "));
