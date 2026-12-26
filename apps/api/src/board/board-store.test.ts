import { BOARD, REPORT } from "@repo/config";
import type { Database } from "@repo/db";
import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it } from "vitest";
import { supabaseBoardStore } from "./board-store";

const STATS = {
  week: 50,
  from: "2026-12-07",
  to: "2026-12-13",
  assigned: 14,
  passed: 13,
  percent: 92,
  debts: 1,
  violations: 3,
  leisureMin: 95,
  leisureTasks: 2,
};
/** The service role skips RLS, so what keeps users apart is in these queries. */
let calls: { path: string; query: URLSearchParams }[];
const rows: Record<string, unknown> = {
  contracts: { current_streak: 3, best_streak: 8 },
  tasks: [{ id: "t1", why: "w", window_id: "w1" }],
  debt_ledger: [
    { delta: 1, reason: "unfinished", at: "2026-12-06T17:01:00+00:00", tasks: { title: "3Sum" } },
    { delta: -4, reason: "bankrupt", at: "2026-12-05T17:01:00+00:00", tasks: null },
  ],
  weekly_reports: [
    {
      stats: { ...STATS, extra: 1 },
      forecast: { date: "2027-01-11", lateDays: -79 },
    },
    { stats: { ...STATS, percent: null, leisureTasks: null }, forecast: null },
  ],
  discipline_records: [{ kind: "bankruptcy", at: "2026-12-05T17:01:00+00:00" }],
};

const store = supabaseBoardStore(
  createClient<Database>("http://db.test", "key", {
    auth: { persistSession: false },
    global: {
      fetch: async (input) => {
        const url = new URL(String(input));
        calls.push({ path: url.pathname, query: url.searchParams });
        return Response.json(rows[url.pathname.replace("/rest/v1/", "")]);
      },
    },
  }),
);
const queryOf = (table: string) => {
  const call = calls.find((c) => c.path === `/rest/v1/${table}`);
  return Object.fromEntries(call?.query ?? []);
};
beforeEach(() => {
  calls = [];
});

describe("board store", () => {
  it("BOARD-01: the words of the tasks, of this user only", async () => {
    expect(await store.taskTexts("u1", ["t1", "t2"])).toEqual([
      { id: "t1", why: "w", windowId: "w1" },
    ]);
    expect(queryOf("tasks")).toMatchObject({ user_id: "eq.u1", id: "in.(t1,t2)" });
    calls = [];
    expect(await store.taskTexts("u1", [])).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("REP-08: the reports of this user, newest first, no more than the page shows", async () => {
    expect(await store.reports("u1")).toEqual([
      { ...STATS, forecast: { date: "2027-01-11", lateDays: -79 } },
      { ...STATS, percent: null, leisureTasks: null, forecast: null },
    ]);
    expect(queryOf("weekly_reports")).toMatchObject({
      user_id: "eq.u1",
      order: "week_start.desc",
      limit: String(REPORT.HISTORY),
    });
  });

  it("BOARD-05: the record of this user, newest first, the log no longer than it may be", async () => {
    expect(await store.record("u1", "c1")).toEqual({
      streak: { current: 3, best: 8 },
      ledger: [
        { delta: 1, reason: "unfinished", at: "2026-12-06T17:01:00.000Z", title: "3Sum" },
        { delta: -4, reason: "bankrupt", at: "2026-12-05T17:01:00.000Z", title: null },
      ],
      discipline: [{ kind: "bankruptcy", at: "2026-12-05T17:01:00.000Z" }],
    });
    expect(queryOf("contracts")).toMatchObject({ user_id: "eq.u1", id: "eq.c1" });
    expect(queryOf("debt_ledger")).toMatchObject({
      user_id: "eq.u1",
      order: "at.desc,id.asc",
      limit: String(BOARD.RECORD_LIMIT),
    });
    expect(queryOf("discipline_records")).toMatchObject({ user_id: "eq.u1", order: "at.desc" });
  });

  it("BOARD-05: without a contract there is no streak to ask for", async () => {
    expect((await store.record("u1", null)).streak).toEqual({ current: 0, best: 0 });
    expect(calls.some((c) => c.path.endsWith("/contracts"))).toBe(false);
  });
});
