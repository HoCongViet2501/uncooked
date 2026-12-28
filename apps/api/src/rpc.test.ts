import { EMAIL, REPORT, RULES } from "@repo/config";
import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { supabaseExitStore } from "./contract/exit-store";
import worker from "./index";
import { supabaseOutboxStore } from "./jobs/outbox-store";
import { supabaseReportStore } from "./jobs/report-store";

const NOW = "2026-12-10T13:07:00.000Z";
let calls: { rpc: string; args: unknown }[] = [];
const record = (answer: unknown) => async (input: RequestInfo | URL, init?: RequestInit) => {
  calls.push({
    rpc:
      new URL(input instanceof Request ? input.url : String(input)).pathname.split("/").pop() ?? "",
    args: init?.body ? JSON.parse(String(init.body)) : null,
  });
  return Response.json(answer);
};
const db = (answer: unknown) =>
  createClient("http://db.test", "key", { global: { fetch: record(answer) } }) as never;

afterEach(() => {
  calls = [];
  vi.unstubAllGlobals();
});

describe("what the database is asked", () => {
  it("OUT-08, OUT-09: how old mail may be, and when it may be tried again", async () => {
    expect(await supabaseOutboxStore(db([]), () => {}).claim(NOW)).toEqual([]);
    expect(calls).toEqual([
      {
        rpc: "claim_emails",
        args: {
          p_now: NOW,
          p_since: "2026-12-09T14:07:00.000Z",
          p_tried_before: "2026-12-10T12:37:00.000Z",
          p_days: RULES.EXIT_FACTS_DAYS,
          p_limit: EMAIL.BATCH,
        },
      },
    ]);
  });

  it("OUT-01, OUT-04: a user or a token, never both", async () => {
    const store = supabaseExitStore(db(null));
    expect(await store.byUser("u1", NOW)).toEqual({ otherSeenAt: null, contract: null });
    expect(await store.byToken("hash", NOW)).toBeNull();
    const both = { p_now: NOW, p_days: 30 };
    expect(calls.map((c) => c.args)).toEqual([
      { ...both, p_user_id: "u1", p_token_hash: null },
      { ...both, p_user_id: null, p_token_hash: "hash" },
    ]);
  });

  it("OUT-03: everything that core decided goes in one call", async () => {
    const store = supabaseExitStore(db(true));
    const discipline = [{ kind: "abandoned" as const, at: NOW }];
    const contract = { status: "abandoned" as const, signedAt: NOW, lastWarningSentAt: NOW };
    expect(await store.end({ id: "c1", revision: 4, contract, discipline }, "hash")).toBe(true);
    await store.end(null, "hash");
    expect(calls.map((c) => c.args)).toEqual([
      {
        p_contract_id: "c1",
        p_revision: 4,
        p_status: "abandoned",
        p_warned_at: NOW,
        p_discipline: discipline,
        p_token_hash: "hash",
      },
      expect.objectContaining({ p_contract_id: null, p_token_hash: "hash", p_discipline: [] }),
    ]);
  });

  it("REP-01, REP-07: the weeks that ended, and the reports in one call", async () => {
    expect(await supabaseReportStore(db([]), () => {}).weekEnds(NOW)).toEqual([]);
    expect(await supabaseReportStore(db(1), () => {}).save([])).toBe(1);
    expect(calls).toEqual([
      { rpc: "load_week_ends", args: { p_now: NOW, p_limit: REPORT.BATCH } },
      { rpc: "save_reports", args: { p_rows: [] } },
    ]);
  });

  it("OUT-07: the hourly run looks for mail only with an account and a sender", async () => {
    vi.stubGlobal("fetch", vi.fn(record([])));
    vi.spyOn(console, "info").mockImplementation(() => {});
    const env = {
      SUPABASE_URL: "http://db.test",
      SUPABASE_SERVICE_ROLE_KEY: "key",
      APP_ORIGIN: "http://localhost:5173",
    };
    const run = async (more: object) => {
      calls = [];
      await worker.scheduled({ cron: "7 * * * *" } as ScheduledController, { ...env, ...more });
      return calls.map((c) => c.rpc);
    };
    const jobs = ["load_due_changes", "load_silent", "load_week_ends"];
    expect(await run({})).toEqual(jobs);
    expect(await run({ EMAIL_API_KEY: "k" })).toEqual(jobs);
    expect(await run({ EMAIL_FROM: "a@b.example" })).toEqual(jobs);
    expect(await run({ EMAIL_API_KEY: "k", EMAIL_FROM: "a@b.example" })).toEqual([
      ...jobs,
      "claim_emails",
    ]);
  });
});
