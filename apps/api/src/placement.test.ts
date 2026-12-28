import { AiUnavailableError } from "@repo/ai";
import type { Profile } from "@repo/core";
import { placementTopics } from "@repo/playbooks";
import { ExternalApiError } from "@repo/verifiers";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp, type Deps } from "./app";
import type { Placement, PlacementStore } from "./placement-store";
import type { SourcesStore } from "./sources-store";
import type { Draft } from "./store";
import { step3 } from "./test-stubs";

const USER = "00000000-0000-0000-0000-00000000000a";
const START = "2026-12-26T02:00:00.000Z";
const at = (seconds: number) => new Date(Date.parse(START) + seconds * 1000).toISOString();
const GOAL = {
  statement: "Thi cuối kỳ",
  metric: "điểm thi",
  target: "8/10",
  deadline: "2027-01-23",
  assumptions: [],
  confirmed: true,
  source: { model: "m", promptVersion: "goal-normalize@3" },
};
const chapter = (n: number) => ({
  id: `m1:${n}`,
  title: `Chương ${n}`,
  topics: ["epsilon"],
  pages: null,
});
const PERFECT = { level: "advanced" as const, weakAreas: [], correct: 15, total: 15 };
const week = { weekIndex: 0, title: "Nền", items: ["Xong chương 1"], chapterIds: [] };

/** In-memory world behind the routes; every test may change it. */
let draft: Draft;
let state: Awaited<ReturnType<SourcesStore["getSources"]>>;
let placement: Placement | null;
let sources: Record<string, unknown>[];
let now: string;
let deps: Deps;
let calls: string[];

beforeEach(() => {
  calls = [];
  sources = [];
  now = START;
  placement = null;
  draft = { id: "c1", playbookSlug: "student-exam", playbookVersion: 1, goal: GOAL };
  state = {
    connections: [],
    materials: [
      {
        id: "m1",
        title: "Giáo trình",
        path: "p",
        domains: [],
        pageCount: 9,
        outline: { chapters: [chapter(1), chapter(2)] },
      },
    ],
    roadmap: [week],
    placementDone: false,
  };
  const profile: Profile = {
    displayName: null,
    timezone: "Asia/Ho_Chi_Minh",
    ageConfirmed: true,
    locale: "vi",
  };
  let ids = 0;
  const placements: PlacementStore = {
    getPlacement: async () => structuredClone(placement),
    createPlacement: async (_u, _d, input) => {
      if (placement !== null) return false;
      ids += 1;
      sources.push({ source: input.source });
      placement = { id: `p${ids}`, startedAt: input.startedAt, items: input.items, result: null };
      return true;
    },
    deletePlacement: async () => {
      placement = null;
      state.placementDone = false;
    },
    discardUnfinished: async (_u, id) => {
      if (placement?.id === id && placement.result === null) placement = null;
    },
    saveResult: async (_u, id, result) => {
      if (placement?.id !== id || placement.result !== null) return false;
      placement.result = result;
      state.placementDone = true;
      return true;
    },
  };
  deps = {
    ...step3,
    allowedOrigin: "http://localhost:5173",
    verifyToken: async (t) => (t === "good" ? USER : null),
    store: {
      getProfile: async () => profile,
      saveProfile: async () => {},
      hasActiveContract: async () => false,
    },
    onboarding: {
      getDraft: async () => draft,
      startDraft: async () => draft,
      saveGoal: async () => true,
    },
    sources: { ...step3.sources, getSources: async () => structuredClone(state) },
    placements,
    normalizeGoal: async () => {
      throw new Error("unused");
    },
    now: () => now,
    random: () => 0,
    writePlacement: async (input) => {
      calls.push("ai");
      return {
        value: Array.from({ length: input.count }, (_, i) => ({
          topic: input.topics[i % input.topics.length]?.title ?? "",
          question: `Câu ${i + 1}?`,
          options: ["đúng", "sai 1", "sai 2", "sai 3"],
          answer: 0,
        })),
        model: "flash",
        promptVersion: "placement-quiz@1",
      };
    },
    leetcodeStats: async () => ({ easy: 60, medium: 40, hard: 2, tagSolved: { array: 50 } }),
    recentAccepted: async () => [],
  };
});

async function request(method: string, path = "", body?: unknown, token = "good") {
  const res = await createApp(deps).request(`/onboarding/placement${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const json: unknown = await res.json();
  return { status: res.status, body: json as Record<string, unknown> };
}
const submit = (body: object) => request("POST", "/submit", { placementId: "p1", ...body });
/** Answers that are right for the first `n` questions, from the stored test. */
const right = (n: number) =>
  placement?.items.type === "quiz"
    ? placement.items.questions.map((q, i) => (i < n ? q.answer : null))
    : [];
const useLeetcode = () => {
  draft = { ...draft, playbookSlug: "dev-leetcode" };
  state.materials = [];
  state.connections = [
    { provider: "leetcode", username: "alice", verified: true, code: null, repo: null },
  ];
};

describe("placement quiz", () => {
  it("shows the test before it starts, without calling the AI", async () => {
    expect(await request("GET")).toEqual({
      status: 200,
      body: {
        step: "placement",
        kind: "quiz",
        minutes: 15,
        questions: 15,
        test: null,
        expired: false,
        result: null,
      },
    });
    expect(calls).toEqual([]);
  });

  it("starts with one question per minute and never sends an answer (rule 6)", async () => {
    const res = await request("POST");
    expect(res.status).toBe(200);
    const test = res.body.test as { id: string; secondsLeft: number; questions: object[] };
    expect(test).toMatchObject({ id: "p1", secondsLeft: 900 });
    expect(test.questions).toHaveLength(15);
    for (const q of test.questions) expect(Object.keys(q).sort()).toEqual(["options", "question"]);
    expect(JSON.stringify((await request("GET")).body)).not.toContain("answer");
    expect(sources).toEqual([{ source: { model: "flash", promptVersion: "placement-quiz@1" } }]);
  });

  it("ONB-18: past the limit no quiz is written, but an open one can still be seen and handed in", async () => {
    deps.aiCalls = { take: async () => false };
    expect(await request("POST")).toEqual({ status: 429, body: { error: "AI_LIMIT" } });
    expect(calls).toEqual([]);
    expect(placement).toBeNull();
    deps.aiCalls = { take: async () => true };
    await request("POST");
    deps.aiCalls = { take: async () => false };
    expect((await request("POST")).body.test).toMatchObject({ id: "p1" });
    expect((await submit({ answers: right(15) })).status).toBe(200);
  });

  it("ONB-18: the LeetCode test uses no AI and is not counted", async () => {
    useLeetcode();
    deps.aiCalls = { take: async () => false };
    expect((await request("POST")).status).toBe(200);
  });

  it("shuffles the options but keeps the correct one", async () => {
    await request("POST");
    const items = placement?.items;
    if (items?.type !== "quiz") throw new Error("expected a quiz");
    for (const q of items.questions) expect(q.options[q.answer]).toBe("đúng");
    expect(items.questions.every((q) => q.answer === 0)).toBe(false);
  });

  it("starts the clock after the AI has answered", async () => {
    const write = deps.writePlacement;
    deps.writePlacement = async (input) => {
      now = at(25);
      return write(input);
    };
    await request("POST");
    expect(placement?.startedAt).toBe(at(25));
  });

  it("ONB-08: starting again while open returns the same test and the same clock", async () => {
    await request("POST");
    now = at(300);
    const again = await request("POST");
    expect(again.body.test).toMatchObject({ id: "p1", secondsLeft: 600 });
    expect(calls).toEqual(["ai"]);
  });

  it("ONB-08: a late quiz is refused, and starting again gives new questions", async () => {
    await request("POST");
    now = at(15 * 60 + 91);
    expect(await submit({ answers: right(15) })).toEqual({
      status: 422,
      body: { error: "PLACEMENT_EXPIRED" },
    });
    expect((await request("GET")).body).toMatchObject({ test: null, expired: true, result: null });
    expect((await request("POST")).body.test).toMatchObject({ id: "p2", secondsLeft: 900 });
    expect(calls).toEqual(["ai", "ai"]);
  });

  it("ONB-09: scores the quiz and moves on to the schedule", async () => {
    await request("POST");
    now = at(15 * 60 + 90);
    const res = await submit({ answers: right(9) });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      step: "schedule",
      test: null,
      result: { level: "intermediate", correct: 9, total: 15 },
    });
    expect((await request("GET")).body).toMatchObject({ result: { level: "intermediate" } });
  });

  it("ONB-07: gives one result; a second submit or start is refused", async () => {
    await request("POST");
    await submit({ answers: right(15) });
    const done = { status: 409, body: { error: "PLACEMENT_DONE" } };
    expect(await submit({ answers: right(0) })).toEqual(done);
    expect(await request("POST")).toEqual(done);
    expect(placement?.result?.level).toBe("advanced");
  });

  it("ONB-07: refuses before the sources and the roadmap are complete", async () => {
    state.roadmap = [];
    for (const res of [await request("GET"), await request("POST"), await submit({ answers: [] })])
      expect(res).toEqual({ status: 409, body: { error: "SOURCES_INCOMPLETE" } });
    draft = { ...draft, goal: { ...GOAL, confirmed: false } };
    expect((await request("POST")).body).toEqual({ error: "GOAL_NOT_CONFIRMED" });
    expect(calls).toEqual([]);
  });

  it("refuses answers for another test, the wrong shape or without a test", async () => {
    expect((await submit({ answers: [] })).body).toEqual({ error: "NO_PLACEMENT" });
    await request("POST");
    expect((await request("POST", "/submit", { placementId: "old", answers: [] })).body).toEqual({
      error: "PLACEMENT_CHANGED",
    });
    for (const body of [{ answers: [4] }, { answers: ["0"] }, { giveUp: true }, {}])
      expect((await submit(body)).body).toEqual({ error: "INVALID_BODY" });
    expect(placement?.result).toBeNull();
  });

  it("does not keep a test for a goal or material that changed while the AI was writing", async () => {
    const write = deps.writePlacement;
    deps.writePlacement = async (input) => {
      draft = { ...draft, goal: { ...GOAL, target: "9/10" } };
      return write(input);
    };
    expect(await request("POST")).toEqual({ status: 409, body: { error: "DRAFT_CHANGED" } });
    expect(placement).toBeNull();
  });

  it("answers DRAFT_CHANGED when the test disappears during the submit", async () => {
    await request("POST");
    deps.placements.saveResult = async () => false;
    expect(await submit({ answers: [] })).toEqual({
      status: 409,
      body: { error: "DRAFT_CHANGED" },
    });
  });

  it("answers 503 when no AI model works, and nothing is stored", async () => {
    deps.writePlacement = async () => {
      throw new AiUnavailableError([]);
    };
    expect(await request("POST")).toEqual({ status: 503, body: { error: "AI_UNAVAILABLE" } });
    expect(placement).toBeNull();
  });

  it("removes the test again when a source changes while it is being saved", async () => {
    const create = deps.placements.createPlacement;
    deps.placements.createPlacement = async (...args) => {
      const created = await create(...args);
      state.materials = [];
      return created;
    };
    expect((await request("POST")).body).toEqual({ error: "DRAFT_CHANGED" });
    expect(placement).toBeNull();
  });

  it("does not keep a test for material that changed while the AI was writing", async () => {
    const write = deps.writePlacement;
    deps.writePlacement = async (input) => {
      state.materials[0]?.outline?.chapters.pop();
      return write(input);
    };
    expect((await request("POST")).body).toEqual({ error: "DRAFT_CHANGED" });
    expect(placement).toBeNull();
  });

  it("shows the test of the faster tab instead of its own", async () => {
    deps.placements.createPlacement = async (_u, _d, input) => {
      placement = { id: "other", startedAt: START, items: input.items, result: null };
      return false;
    };
    expect((await request("POST")).body.test).toMatchObject({ id: "other" });
  });

  it("ONB-07: a start never removes a result saved a moment earlier", async () => {
    await request("POST");
    // The sources were read before the other tab's submit, the placement after it.
    if (placement) placement.result = PERFECT;
    expect((await request("POST")).body).toEqual({ error: "PLACEMENT_DONE" });
    expect(placement?.result?.level).toBe("advanced");
  });

  it("ONB-07: the slower of two submits learns that the test is done", async () => {
    await request("POST");
    deps.placements.saveResult = async () => {
      if (placement) placement.result = PERFECT;
      return false;
    };
    expect((await submit({ answers: [] })).body).toEqual({ error: "PLACEMENT_DONE" });
  });

  it("uses the playbook's own topics when it has no material", async () => {
    draft = { ...draft, playbookSlug: "dev-ai-oss" };
    state.materials = [];
    state.connections = [
      { provider: "github", username: "a", verified: true, code: null, repo: "a/log" },
    ];
    const write = deps.writePlacement;
    let topics: unknown;
    deps.writePlacement = async (input) => {
      topics = input.topics;
      return write(input);
    };
    await request("POST");
    expect(topics).toEqual(placementTopics("dev-ai-oss", "vi"));
  });
});

describe("placement from LeetCode", () => {
  beforeEach(useLeetcode);

  it("gives one easy problem that was not accepted recently", async () => {
    deps.recentAccepted = async () => [{ slug: "two-sum", at: at(-900) }];
    const res = await request("POST");
    expect(res.body).toMatchObject({ kind: "leetcode", minutes: 10 });
    expect(res.body.test).toEqual({
      id: "p1",
      secondsLeft: 600,
      problem: { slug: "valid-parentheses", title: "Valid Parentheses" },
    });
    expect(calls).toEqual([]);
    expect(sources).toEqual([{ source: null }]);
  });

  it("ONB-10: an AC in time gives the level of the statistics", async () => {
    await request("POST");
    deps.recentAccepted = async () => [{ slug: "two-sum", at: at(300) }];
    // Submitted late, but the AC itself was in time.
    now = at(3600);
    const res = await submit({ giveUp: false });
    expect(res.body).toMatchObject({
      step: "schedule",
      result: { level: "intermediate", solvedInTime: true },
    });
    expect((res.body.result as { weakAreas: string[] }).weakAreas).toHaveLength(5);
  });

  it("ONB-10: while time is left, a missing AC is not final unless the user gives up", async () => {
    await request("POST");
    now = at(10 * 60 + 90);
    expect(await submit({ giveUp: false })).toEqual({
      status: 422,
      body: { error: "NOT_SOLVED_YET" },
    });
    expect((await submit({ giveUp: true })).body).toMatchObject({
      result: { level: "beginner", solvedInTime: false },
    });
  });

  it("ONB-10: after the limit a missing AC lowers the level by one", async () => {
    await request("POST");
    now = at(10 * 60 + 91);
    // The test stays: the AC may have been in time.
    expect((await request("GET")).body.test).toMatchObject({ id: "p1", secondsLeft: 0 });
    expect((await request("POST")).body.test).toMatchObject({ id: "p1" });
    expect((await submit({ giveUp: false })).body).toMatchObject({
      result: { level: "beginner" },
    });
  });

  it("answers 503 while LeetCode is down and keeps the test for another try", async () => {
    const down = async () => {
      throw new ExternalApiError("leetcode", "HTTP 403");
    };
    const recent = deps.recentAccepted;
    deps.recentAccepted = down;
    expect(await request("POST")).toEqual({ status: 503, body: { error: "LEETCODE_UNAVAILABLE" } });
    deps.recentAccepted = recent;
    await request("POST");
    deps.leetcodeStats = down;
    expect((await submit({ giveUp: true })).status).toBe(503);
    expect(placement?.result).toBeNull();
  });
});
