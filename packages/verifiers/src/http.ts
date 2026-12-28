import { EXTERNAL_API_TIMEOUT_MS } from "@repo/config";
import type { z } from "zod";

/** An outside API did not answer, refused, or changed its schema; the user can retry later. */
export class ExternalApiError extends Error {
  constructor(
    readonly service: "leetcode" | "github" | "huggingface",
    readonly reason: string,
  ) {
    super(`${service}: ${reason}`);
  }
}

type Request = { url: string; init: RequestInit; notFound?: number | number[] };

/** Fetch JSON and parse it with Zod; null only for a status the caller takes as "not found". */
export async function fetchJson<T>(
  service: ExternalApiError["service"],
  { url, init, notFound }: Request,
  schema: z.ZodType<T>,
  fetchFn: typeof fetch,
): Promise<T | null> {
  try {
    const res = await fetchFn(url, {
      ...init,
      signal: AbortSignal.timeout(EXTERNAL_API_TIMEOUT_MS),
    });
    if ([notFound].flat().includes(res.status)) return null;
    if (!res.ok) throw new ExternalApiError(service, `HTTP ${res.status}`);
    const json: unknown = await res.json();
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw new ExternalApiError(service, "unexpected response");
    return parsed.data;
  } catch (error) {
    if (error instanceof ExternalApiError) throw error;
    throw new ExternalApiError(service, error instanceof Error ? error.name : "unknown");
  }
}
