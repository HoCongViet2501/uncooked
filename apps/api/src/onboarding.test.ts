import { AiUnavailableError, type NormalizedGoal } from "@repo/ai";
import type { Profile } from "@repo/core";
import { describe, expect, it } from "vitest";
import { createApp, type Deps } from "./app";
import type { Draft, OnboardingStore, ProfileStore, StoredGoal } from "./store";
import { step3 } from "./test-stubs";

const USER = "00000000-0000-0000-0000-00000000000a";
const NOW = "2026-12-25T02:00:00.000Z"; // 25/12 in Vietnam

type Ai = Deps["normalizeGoal"];
const goal = (over: Partial<NormalizedGoal> = {}): NormalizedGoal => ({
  statement: "Sẵn sàng phỏng vấn",
  metric: "medium trong 35 phút",
  target: "70%",
  deadline: "2027-03-15",
  assumptions: [],
  questions: [],
  ...over,
});

function setup(
  opts: {
    ready?: boolean;
    active?: boolean;
    ai?: Ai;
    draft?: boolean;
    aiCalls?: Deps["aiCalls"];
  } = {},
) {
  const profile: Profile = {
    displayName: null,
    timezone: "Asia/Ho_Chi_Minh",
    ageConfirmed: opts.ready ?? true,
    locale: "vi",
  };
  let draft: Draft | null = opts.draft
    ? { id: "c1", playbookSlug: "dev-leetcode", playbookVersion: 1, goal: null }
    : null;
  let drafts = draft ? 1 : 0;
  const store: ProfileStore = {
    getProfile: async () => profile,
    saveProfile: async () => {},
    hasActiveContract: async () => opts.active ?? false,
  };
  const onboarding: OnboardingStore = {
    getDraft: async () => draft,
    startDraft: async (_u, slug, version) => {
      drafts = 1;
      draft = { id: `c${slug}`, playbookSlug: slug, playbookVersion: version, goal: null };
      return draft;
    },
    saveGoal: async (_u, id, g: StoredGoal) => {
      if (draft?.id !== id) return false;
      draft = { ...draft, goal: g };
      return true;
    },
  };
  const calls: unknown[] = [];
  const normalizeGoal: Ai =
    opts.ai ??
    (async (input) => {
      calls.push(input);
      return { value: goal(), model: "gemini-3.8-flash", promptVersion: "goal-normalize@1" };
    });
  const app = createApp({
    allowedOrigin: "http://localhost:5173",
    verifyToken: async (t) => (t === "good" ? USER : null),
    store,
    onboarding,
    normalizeGoal,
    now: () => NOW,
    ...step3,
    ...(opts.aiCalls ? { aiCalls: opts.aiCalls } : {}),
  });
  return { app, current: () => draft, drafts: () => drafts, calls };
}

const post = (body: unknown) => ({
  method: "POST",
  headers: { Authorization: "Bearer good", "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

describe("POST /onboarding/start", () => {
  it("creates a draft for a known playbook", async () => {
    const s = setup();
    const res = await s.app.request("/onboarding/start", post({ playbookSlug: "student-exam" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      onboarding: {
        contractId: "cstudent-exam",
        playbookSlug: "student-exam",
        step: "goal",
        goal: null,
        goalConfirmed: false,
      },
    });
  });

  it("rejects an unknown playbook, an active contract and an unconfirmed profile", async () => {
    expect(
      (await setup().app.request("/onboarding/start", post({ playbookSlug: "nope" }))).status,
    ).toBe(400);
    const active = await setup({ active: true }).app.request(
      "/onboarding/start",
      post({ playbookSlug: "dev-leetcode" }),
    );
    expect(active.status).toBe(409);
    expect(await active.json()).toEqual({ error: "CONTRACT_ACTIVE" });
    const fresh = await setup({ ready: false }).app.request(
      "/onboarding/start",
      post({ playbookSlug: "dev-leetcode" }),
    );
    expect(fresh.status).toBe(422);
    expect(await fresh.json()).toEqual({ error: "AGE_NOT_CONFIRMED" });
  });
});

describe("POST /onboarding/goal", () => {
  it("ONB-18: every call is counted for the user and the UTC day; past the limit the AI is not called", async () => {
    const taken: unknown[] = [];
    let allowed = true;
    const s = setup({
      draft: true,
      aiCalls: {
        take: async (...args) => {
          taken.push([...args, s.calls.length]);
          return allowed;
        },
      },
    });
    const send = () =>
      s.app.request("/onboarding/goal", post({ text: "giỏi thuật toán", answers: [], round: 0 }));
    expect((await send()).status).toBe(200);
    // Counted before the call, or two tabs could pass the limit together.
    expect(taken).toEqual([[USER, "2026-12-25", 0]]);
    allowed = false;
    const res = await send();
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "AI_LIMIT" });
    expect(s.calls).toHaveLength(1);
  });

  it("ONB-18: a request that never reaches the AI is not counted", async () => {
    const s = setup({
      aiCalls: {
        take: async () => {
          throw new Error("counted");
        },
      },
    });
    const res = await s.app.request(
      "/onboarding/goal",
      post({ text: "giỏi thuật toán", answers: [], round: 0 }),
    );
    expect(res.status).toBe(409);
  });

  it("ONB-02: open questions come back without saving the goal", async () => {
    const s = setup({
      draft: true,
      ai: async () => ({
        value: goal({ questions: ["Ngôn ngữ nào?"] }),
        model: "m",
        promptVersion: "goal-normalize@1",
      }),
    });
    const res = await s.app.request(
      "/onboarding/goal",
      post({ text: "giỏi thuật toán", answers: [], round: 0 }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "questions", questions: ["Ngôn ngữ nào?"] });
    expect(s.current()?.goal).toBeNull();
  });

  it("ONB-01, ONB-03: a valid goal is saved as a proposal with its source; the AI sees the profile's today and zone", async () => {
    const s = setup({ draft: true });
    const res = await s.app.request(
      "/onboarding/goal",
      post({ text: "giỏi thuật toán", answers: [{ question: "Q", answer: "A" }], round: 1 }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      status: "review",
      goal: { deadline: "2027-03-15" },
    });
    expect(s.current()?.goal).toMatchObject({
      deadline: "2027-03-15",
      confirmed: false,
      source: { model: "gemini-3.8-flash", promptVersion: "goal-normalize@1" },
    });
    expect(s.calls[0]).toMatchObject({
      today: "2026-12-25",
      tz: "Asia/Ho_Chi_Minh",
      locale: "vi",
      answers: [{ question: "Q", answer: "A" }],
    });
  });

  it("ONB-01: a deadline outside the window is rejected with the core code", async () => {
    const s = setup({
      draft: true,
      ai: async () => ({ value: goal({ deadline: "2026-12-28" }), model: "m", promptVersion: "p" }),
    });
    const res = await s.app.request(
      "/onboarding/goal",
      post({ text: "x".repeat(10), answers: [], round: 0 }),
    );
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ error: "DEADLINE_TOO_SOON" });
    expect(s.current()?.goal).toBeNull();
  });

  it("ONB-02: a fourth clarification round is refused without calling the AI", async () => {
    const s = setup({ draft: true });
    const res = await s.app.request(
      "/onboarding/goal",
      post({ text: "x".repeat(10), answers: [], round: 4 }),
    );
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "CLARIFY_LIMIT" });
    expect(s.calls).toHaveLength(0);
  });

  it("answers 503 when every AI model fails, and 409 without a draft", async () => {
    const down = setup({
      draft: true,
      ai: async () => {
        throw new AiUnavailableError([]);
      },
    });
    expect(
      (
        await down.app.request(
          "/onboarding/goal",
          post({ text: "x".repeat(10), answers: [], round: 0 }),
        )
      ).status,
    ).toBe(503);
    const none = await setup().app.request(
      "/onboarding/goal",
      post({ text: "x".repeat(10), answers: [], round: 0 }),
    );
    expect(none.status).toBe(409);
    expect(await none.json()).toEqual({ error: "NO_DRAFT" });
  });

  it("rejects a malformed body", async () => {
    const s = setup({ draft: true });
    for (const body of [
      { text: "" },
      { text: "x".repeat(2001), answers: [], round: 0 },
      { text: "abc", answers: "no", round: 0 },
    ]) {
      expect((await s.app.request("/onboarding/goal", post(body))).status).toBe(400);
    }
  });
});

describe("GET /me onboarding fields", () => {
  it("reports the draft step and whether a contract is active", async () => {
    const s = setup({ draft: true });
    const res = await s.app.request("/me", { headers: { Authorization: "Bearer good" } });
    expect(await res.json()).toMatchObject({
      hasActiveContract: false,
      onboarding: { contractId: "c1", playbookSlug: "dev-leetcode", step: "goal" },
    });
  });

  it("ONB-03: returns the proposed goal without its source; the step stays goal until confirmed", async () => {
    const s = setup({ draft: true });
    await s.app.request(
      "/onboarding/goal",
      post({ text: "giỏi thuật toán", answers: [], round: 0 }),
    );
    const res = await s.app.request("/me", { headers: { Authorization: "Bearer good" } });
    const body = (await res.json()) as {
      onboarding: { step: string; goalConfirmed: boolean; goal: Record<string, unknown> };
    };
    expect(body.onboarding.step).toBe("goal");
    expect(body.onboarding.goalConfirmed).toBe(false);
    expect(body.onboarding.goal).toMatchObject({ deadline: "2027-03-15" });
    expect(body.onboarding.goal).not.toHaveProperty("source");
    expect(body.onboarding.goal).not.toHaveProperty("confirmed");
  });

  it("ONB-02: questions after the last answered round end in CLARIFY_LIMIT, not unanswerable questions", async () => {
    const s = setup({
      draft: true,
      ai: async () => ({
        value: goal({ questions: ["Còn gì nữa?"] }),
        model: "m",
        promptVersion: "p",
      }),
    });
    const res = await s.app.request(
      "/onboarding/goal",
      post({ text: "x".repeat(10), answers: [], round: 3 }),
    );
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "CLARIFY_LIMIT" });
    const earlier = await s.app.request(
      "/onboarding/goal",
      post({ text: "x".repeat(10), answers: [], round: 2 }),
    );
    expect(await earlier.json()).toEqual({ status: "questions", questions: ["Còn gì nữa?"] });
  });

  it("a goal for a draft replaced meanwhile is not reported as accepted", async () => {
    const s = setup({ draft: true });
    const app = createApp({
      allowedOrigin: "http://localhost:5173",
      verifyToken: async () => USER,
      store: {
        getProfile: async () => ({
          displayName: null,
          timezone: "Asia/Ho_Chi_Minh",
          ageConfirmed: true,
          locale: "vi",
        }),
        saveProfile: async () => {},
        hasActiveContract: async () => false,
      },
      onboarding: {
        getDraft: async () => ({
          id: "gone",
          playbookSlug: "dev-leetcode",
          playbookVersion: 1,
          goal: null,
        }),
        startDraft: async () => {
          throw new Error("unused");
        },
        saveGoal: async () => false,
      },
      normalizeGoal: async () => ({ value: goal(), model: "m", promptVersion: "p" }),
      now: () => NOW,
      ...step3,
    });
    const res = await app.request(
      "/onboarding/goal",
      post({ text: "x".repeat(10), answers: [], round: 0 }),
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "DRAFT_CHANGED" });
    expect(s.drafts()).toBe(1);
  });

  it("refuses goals once a contract is active", async () => {
    const res = await setup({ draft: true, active: true }).app.request(
      "/onboarding/goal",
      post({ text: "x".repeat(10), answers: [], round: 0 }),
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "CONTRACT_ACTIVE" });
  });

  it("switching playbook replaces the draft instead of adding one", async () => {
    const s = setup({ draft: true });
    await s.app.request("/onboarding/start", post({ playbookSlug: "student-exam" }));
    expect(s.drafts()).toBe(1);
    expect(s.current()?.playbookSlug).toBe("student-exam");
    expect(s.current()?.goal).toBeNull();
  });
});
