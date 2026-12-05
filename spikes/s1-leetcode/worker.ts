import { LeetCode } from "leetcode-query";
import { fetchAboutMe, fetchRecentAc, type ProbeResult } from "./queries";

type Env = { GEMINI_API_KEY?: string };

type Route = (url: URL, env: Env) => Promise<unknown>;

async function viaLib<T>(fn: (lc: LeetCode) => Promise<T>): Promise<ProbeResult<T>> {
  const started = performance.now();
  const elapsed = (): number => Math.round(performance.now() - started);
  try {
    const data = await fn(new LeetCode());
    return { ok: true, data, status: 200, ms: elapsed() };
  } catch (err) {
    const error = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    return { ok: false, status: 0, ms: elapsed(), error, bodySnippet: "" };
  }
}

function username(url: URL): string {
  const u = url.searchParams.get("u");
  if (!u) throw new Error("missing ?u=");
  return u;
}

const routes: Record<string, Route> = {
  "/leetcode/recent": async (url) =>
    url.searchParams.get("via") === "lib"
      ? viaLib((lc) => lc.recent_submissions(username(url), 20))
      : fetchRecentAc(username(url), 20),
  "/leetcode/profile": async (url) =>
    url.searchParams.get("via") === "lib"
      ? viaLib(async (lc) => (await lc.user(username(url))).matchedUser?.profile.aboutMe ?? null)
      : fetchAboutMe(username(url)),
  // S3 region check: does Gemini accept requests from Cloudflare egress?
  "/gemini": async (url, env) => {
    if (!env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY secret not set");
    const model = url.searchParams.get("model") ?? "gemini-3.5-flash-lite";
    const started = performance.now();
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
      body: JSON.stringify({ contents: [{ parts: [{ text: "Reply with the single word: ok" }] }] }),
    });
    const text = await res.text();
    return { status: res.status, ms: Math.round(performance.now() - started), bodySnippet: text.slice(0, 200) };
  },
  "/mock-llm": async (url) => {
    const delayMs = Math.min(Number(url.searchParams.get("delayMs") ?? "1500"), 10_000);
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return { ok: true, delayMs };
  },
};

export const worker: ExportedHandler<Env> = {
  async fetch(request, env) {
    const url = new URL(request.url);
    const route = routes[url.pathname];
    if (!route) return Response.json({ error: "not found" }, { status: 404 });
    const colo = (request.cf as { colo?: string } | undefined)?.colo ?? "local";
    try {
      return Response.json({ colo, result: await route(url, env) });
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      return Response.json({ colo, error }, { status: 400 });
    }
  },
};

// Workers runtime requires the handler as the default export.
export default worker;
