import type { Database } from "@repo/db";
import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it } from "vitest";
import { supabaseWorkStore } from "./work-store";

/** The conditions of the real queries; what they do in Postgres is tested with pgTAP. */
const NOW = "2026-12-07T13:00:00.000Z";
const LATER = "2026-12-07T13:03:00.000Z";
let answer: unknown;
let calls: { method: string; path: string; query: Record<string, string>; body: unknown }[];

const store = supabaseWorkStore(
  createClient<Database>("http://db.test", "key", {
    auth: { persistSession: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        calls.push({
          method: init?.method ?? "GET",
          path: url.pathname,
          query: Object.fromEntries(url.searchParams),
          body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
        });
        return new Response(JSON.stringify(answer), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    },
  }),
);
beforeEach(() => {
  answer = [];
  calls = [];
});

describe("claims", () => {
  it("VER-08: a submission is claimed only when it is due and undecided", async () => {
    expect(await store.claimSubmission("s1", NOW, LATER, 1)).toBe(false);
    answer = [{ id: "s1" }];
    expect(await store.claimSubmission("s1", NOW, LATER, 1)).toBe(true);
    expect(calls[0]).toMatchObject({
      method: "PATCH",
      path: "/rest/v1/submissions",
      query: { id: "eq.s1", verdict: "is.null", grade_after: `lte.${NOW}` },
      body: { grade_after: LATER, grade_tries: 1 },
    });
  });

  it("APL-08: an appeal is claimed only when it is due and open", async () => {
    expect(await store.claimAppeal("s1", NOW, LATER)).toBe(false);
    expect(calls[0]).toMatchObject({
      path: "/rest/v1/appeals",
      query: { submission_id: "eq.s1", result: "is.null", retry_after: `lte.${NOW}` },
      body: { retry_after: LATER },
    });
  });

  it("VER-14: a task is claimed only for its owner and only when nobody has it", async () => {
    expect(await store.claimTask("u1", "t1", NOW, LATER)).toBe(false);
    expect(calls[0]).toMatchObject({
      path: "/rest/v1/tasks",
      query: {
        id: "eq.t1",
        user_id: "eq.u1",
        or: `(work_after.is.null,work_after.lte.${NOW})`,
      },
      body: { work_after: LATER },
    });
  });

  it("VER-06: an answer is stored only on the version of the quiz that was read", async () => {
    const run = { responses: [1], questionStartedAt: NOW, score: null, passed: null };
    expect(await store.saveQuiz("q1", 3, run)).toBe(false);
    expect(calls[0]).toMatchObject({
      path: "/rest/v1/quizzes",
      query: { id: "eq.q1", revision: "eq.3" },
      body: { responses: [1], question_started_at: NOW, revision: 4 },
    });
  });

  it("a finished submission is not reopened by a slow run", async () => {
    await store.releaseSubmission("s1", {}, LATER);
    expect(calls[0]?.query).toMatchObject({ id: "eq.s1", verdict: "is.null" });
  });
});

describe("evidence", () => {
  it("VER-01: only an account whose owner proved it counts", async () => {
    answer = [{ external_username: "alice", repo: null }];
    expect(await store.connection("u1", "leetcode")).toEqual({ username: "alice", repo: null });
    expect(calls[0]?.query).toMatchObject({
      user_id: "eq.u1",
      provider: "eq.leetcode",
      verified_at: "not.is.null",
    });
  });

  it("VER-02: commits of the user's other tasks", async () => {
    answer = [{ payload: { commits: ["a", "b"] } }, { payload: null }];
    expect(await store.usedCommits("u1", "t1", NOW)).toEqual(["a", "b"]);
    expect(calls[0]?.query).toMatchObject({
      user_id: "eq.u1",
      task_id: "neq.t1",
      submitted_at: `gte.${NOW}`,
    });
  });
});

describe("off-task visits", () => {
  it("SIG-04: those of one session, of this user only", async () => {
    answer = [{ id: "v1", domain: "youtube.com", at: "2026-12-07T13:00:00+00:00" }];
    expect(await store.offTaskOf("u1", "s1")).toEqual([
      { id: "v1", domain: "youtube.com", at: NOW },
    ]);
    expect(calls[0]).toMatchObject({
      method: "GET",
      path: "/rest/v1/violations",
      query: { user_id: "eq.u1", session_id: "eq.s1", kind: "eq.off_task" },
    });
  });
});
