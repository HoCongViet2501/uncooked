// S5 sweep: for each variant x batch size, reset the spike tables, run settle at T and plan at T+31m.
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (to call spike_reset), RUN_TOKEN (worker /run auth).
import { parseArgs } from "node:util";
import { requireEnv } from "../shared/env";

const { values } = parseArgs({
  options: {
    base: { type: "string", default: "http://localhost:8788" },
    batches: { type: "string", default: "5,10,20,40" },
    variants: { type: "string", default: "rest,rpc" },
    now: { type: "string", default: "2026-12-06T18:00:00Z" },
  },
});
const base = values.base ?? "http://localhost:8788";
const T = new Date(values.now ?? "2026-12-06T18:00:00Z");
const T2 = new Date(T.getTime() + 31 * 60_000);

async function reset(): Promise<void> {
  const key = requireEnv("SUPABASE_SERVICE_ROLE_KEY");
  const res = await fetch(`${requireEnv("SUPABASE_URL")}/rest/v1/rpc/spike_reset`, {
    method: "POST",
    headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ p_now: T.toISOString() }),
  });
  if (!res.ok) throw new Error(`spike_reset HTTP ${res.status}`);
}

async function run(variant: string, batch: number, now: Date): Promise<string> {
  const res = await fetch(`${base}/run?variant=${variant}&batch=${batch}&now=${now.toISOString()}`, {
    headers: { authorization: `Bearer ${requireEnv("RUN_TOKEN")}` },
  });
  const body = (await res.json()) as Record<string, unknown>;
  return res.ok
    ? `${res.status} | settled ${body.settled} | planned ${body.planned} | subreq ${body.subrequests} | wall ${body.wallMs}ms`
    : `${res.status} | ERROR ${String(body.error).slice(0, 120)}`;
}

console.log("variant | batch | phase | status | result");
for (const variant of (values.variants ?? "").split(",")) {
  for (const batch of (values.batches ?? "").split(",").map(Number)) {
    await reset();
    console.log(`${variant} | ${batch} | settle | ${await run(variant, batch, T)}`);
    console.log(`${variant} | ${batch} | plan   | ${await run(variant, batch, T2)}`);
  }
}
console.log("CPU time per invocation: read from `wrangler tail --format json` (cpuTime) or Workers Observability.");
