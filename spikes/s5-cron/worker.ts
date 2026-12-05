import { createClient } from "@supabase/supabase-js";
import { countingFetch, planAfter } from "./batch";

type Env = {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  RUN_TOKEN: string;
  PROBE?: Fetcher; // service binding to uncooked-spike-probe (deployed)
  PROBE_ORIGIN?: string; // fallback for local dev
  CRON_VARIANT?: string;
  CRON_BATCH?: string;
};

type Variant = "rest" | "rpc";
type Key = { user_id: string; date: string };
export type BatchResult = { variant: Variant; batch: number; now: string; settled: number; planned: number; subrequests: number; wallMs: number };

const PLAN_SPREAD_MIN = 30;

function localDate(now: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

function nextDate(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function must<T>(result: { data: T | null; error: { message: string } | null }, what: string): T {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data as T;
}

export async function runBatch(env: Env, opts: { variant: Variant; batch: number; now: Date }): Promise<BatchResult> {
  const started = Date.now();
  const counter = countingFetch(fetch);
  const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    global: { fetch: counter.fetch },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const nowIso = opts.now.toISOString();
  // Mock LLM: service binding when deployed (workers.dev -> workers.dev fetch is blocked), plain fetch in local dev.
  const llm = env.PROBE ? countingFetch(env.PROBE.fetch.bind(env.PROBE) as typeof fetch) : countingFetch(fetch);
  const llmOrigin = env.PROBE ? "https://probe" : env.PROBE_ORIGIN;

  // Phase 1: settle users whose local day has ended.
  let settled: Key[] = [];
  if (opts.variant === "rpc") {
    settled = must(await db.rpc("spike_settle_batch", { p_now: nowIso, p_limit: opts.batch }), "settle rpc") as Key[];
  } else {
    const pending = must(
      await db.from("spike_day_plans").select("user_id, date, spike_users(tz)").eq("status", "pending"),
      "pending",
    ) as unknown as (Key & { spike_users: { tz: string } })[];
    const due = pending.filter((p) => localDate(opts.now, p.spike_users.tz) > p.date).slice(0, opts.batch);
    for (const d of due) {
      const claimed = must(
        await db.from("spike_day_plans").update({ status: "settled", settled_at: nowIso })
          .eq("user_id", d.user_id).eq("date", d.date).eq("status", "pending").select("user_id"),
        "claim",
      ) as unknown[];
      if (claimed.length === 0) continue;
      const tasks = must(
        await db.from("spike_tasks").select("status").eq("user_id", d.user_id).eq("date", d.date),
        "tasks",
      ) as { status: string }[];
      const unfinished = tasks.filter((t) => t.status !== "passed").length;
      if (unfinished > 0) {
        must(await db.from("spike_ledger").insert({ user_id: d.user_id, date: d.date, delta: unfinished, reason: "debt" }), "ledger");
      }
      settled.push({ user_id: d.user_id, date: d.date });
    }
  }
  if (settled.length > 0) {
    must(
      await db.from("spike_day_plans").upsert(
        settled.map((s) => ({ ...s, status: "settled", settled_at: nowIso, plan_after: planAfter(s.user_id, nowIso, PLAN_SPREAD_MIN) })),
      ),
      "plan_after",
    );
  }

  // Phase 2: plan users whose plan_after has come (one mock LLM call each).
  const ready = must(
    await db.from("spike_day_plans").select("user_id, date").eq("status", "settled").lte("plan_after", nowIso).limit(opts.batch),
    "ready",
  ) as Key[];
  await Promise.all(ready.map(() => llm.fetch(`${llmOrigin}/mock-llm?delayMs=1500`)));
  if (ready.length > 0) {
    must(await db.from("spike_day_plans").upsert(ready.map((r) => ({ ...r, status: "planned", planned_at: nowIso }))), "planned");
    must(await db.from("spike_day_plans").insert(ready.map((r) => ({ user_id: r.user_id, date: nextDate(r.date), status: "pending" }))), "next day");
    must(
      await db.from("spike_tasks").insert(ready.flatMap((r) => ["scheduled", "scheduled"].map((status) => ({ user_id: r.user_id, date: nextDate(r.date), status })))),
      "next tasks",
    );
  }

  return { variant: opts.variant, batch: opts.batch, now: nowIso, settled: settled.length, planned: ready.length, subrequests: counter.count() + llm.count(), wallMs: Date.now() - started };
}

export const worker: ExportedHandler<Env> = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/run") return Response.json({ error: "not found" }, { status: 404 });
    if (request.headers.get("authorization") !== `Bearer ${env.RUN_TOKEN}`) return Response.json({ error: "unauthorized" }, { status: 401 });
    const variant: Variant = url.searchParams.get("variant") === "rest" ? "rest" : "rpc";
    const batch = Number(url.searchParams.get("batch") ?? "10");
    const now = new Date(url.searchParams.get("now") ?? Date.now());
    try {
      return Response.json(await runBatch(env, { variant, batch, now }));
    } catch (err) {
      return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
    }
  },
  async scheduled(event, env) {
    const variant: Variant = env.CRON_VARIANT === "rest" ? "rest" : "rpc";
    const result = await runBatch(env, { variant, batch: Number(env.CRON_BATCH ?? "10"), now: new Date(event.scheduledTime) });
    console.log(JSON.stringify({ cron: event.cron, ...result }));
  },
};

// Workers runtime requires the handler as the default export.
export default worker;
