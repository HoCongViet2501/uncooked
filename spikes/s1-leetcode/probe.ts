// CLI for S1. Modes:
//   --mode rate          call each route/via N times, print a table (default)
//   --mode watch-profile generate a code, ask the user to paste it into About Me, poll until seen
//   --mode watch-ac      snapshot recent ACs, ask the user to solve one, poll until a new AC appears
import { randomBytes } from "node:crypto";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    base: { type: "string", default: "http://localhost:8787" },
    u: { type: "string", default: "HoCongViet2501" },
    n: { type: "string", default: "5" },
    mode: { type: "string", default: "rate" },
  },
});
const base = values.base ?? "http://localhost:8787";
const user = values.u ?? "HoCongViet2501";

type Payload = {
  colo?: string;
  error?: string;
  result?: { ok: boolean; status: number; ms: number; data?: unknown; error?: string; bodySnippet?: string };
};

async function call(path: string, via: "raw" | "lib"): Promise<Payload> {
  const res = await fetch(`${base}${path}?u=${encodeURIComponent(user)}&via=${via}`);
  return (await res.json()) as Payload;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function rate(n: number): Promise<void> {
  const rows: string[] = ["route | via | ok/total | median ms | colo | sample error"];
  for (const path of ["/leetcode/recent", "/leetcode/profile"]) {
    for (const via of ["raw", "lib"] as const) {
      const results: Payload[] = [];
      for (let i = 0; i < n; i++) {
        results.push(await call(path, via));
        await sleep(500);
      }
      const ok = results.filter((r) => r.result?.ok).length;
      const ms = results.map((r) => r.result?.ms ?? 0).sort((a, b) => a - b);
      const failure = results.find((r) => !r.result?.ok);
      const sample = failure
        ? `${failure.error ?? failure.result?.error ?? ""} ${failure.result?.bodySnippet?.slice(0, 80) ?? ""}`
        : "";
      rows.push(
        `${path} | ${via} | ${ok}/${n} | ${ms[Math.floor(ms.length / 2)]} | ${results[0]?.colo} | ${sample.replace(/\s+/g, " ").trim()}`,
      );
    }
  }
  console.log(rows.join("\n"));
}

async function watchProfile(): Promise<void> {
  const code = `UNCOOKED-${randomBytes(3).toString("hex").toUpperCase()}`;
  console.log(`Paste this into LeetCode About Me and save: ${code}`);
  const started = Date.now();
  while (Date.now() - started < 10 * 60_000) {
    const r = await call("/leetcode/profile", "raw");
    if (typeof r.result?.data === "string" && r.result.data.includes(code)) {
      console.log(`Seen after ${Math.round((Date.now() - started) / 1000)}s (from when the code was printed)`);
      return;
    }
    await sleep(15_000);
  }
  console.log("Not seen within 10 minutes");
}

async function watchAc(): Promise<void> {
  const before = await call("/leetcode/recent", "raw");
  const known = new Set(
    Array.isArray(before.result?.data) ? (before.result.data as { id: string }[]).map((s) => s.id) : [],
  );
  console.log(`Known ACs: ${known.size}. Solve (Accepted) any problem now.`);
  const started = Date.now();
  while (Date.now() - started < 15 * 60_000) {
    const r = await call("/leetcode/recent", "raw");
    const list = Array.isArray(r.result?.data) ? (r.result.data as { id: string; titleSlug: string; timestamp: number }[]) : [];
    const fresh = list.find((s) => !known.has(s.id));
    if (fresh) {
      const lagS = Math.round(Date.now() / 1000 - fresh.timestamp);
      console.log(`New AC ${fresh.titleSlug}: visible ${lagS}s after its submission timestamp`);
      return;
    }
    await sleep(15_000);
  }
  console.log("No new AC within 15 minutes");
}

if (values.mode === "watch-profile") await watchProfile();
else if (values.mode === "watch-ac") await watchAc();
else await rate(Number(values.n));
