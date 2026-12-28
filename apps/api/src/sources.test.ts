import { AiUnavailableError, type RawOutline, type Roadmap } from "@repo/ai";
import type { Profile } from "@repo/core";
import { ExternalApiError } from "@repo/verifiers";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp, type Deps } from "./app";
import type { SourcesStore } from "./sources-store";
import type { Draft, OnboardingStore, ProfileStore } from "./store";
import { step3 } from "./test-stubs";

const USER = "00000000-0000-0000-0000-00000000000a";
const NOW = "2026-12-26T02:00:00.000Z";
const GOAL = {
  statement: "Thi cuối kỳ",
  metric: "điểm thi",
  target: "8/10 chương",
  deadline: "2027-01-23", // 28 days: 4 weeks
  assumptions: [],
  confirmed: true,
  source: { model: "m", promptVersion: "goal-normalize@2" },
};
const RAW: RawOutline = {
  chapters: [{ title: "Giới hạn", topics: ["epsilon"], fromPage: 1, toPage: 2 }],
};
const ROADMAP: Roadmap = {
  phases: [
    { title: "Nền", weeks: 1, objectives: ["Xong chương 1"], chapterIds: ["m1:1"] },
    { title: "Ôn", weeks: 1, objectives: ["2 đề thử"], chapterIds: [] },
  ],
};

/** In-memory world behind the routes; every test may change it. */
let draft: Draft | null;
let active: boolean;
let state: Awaited<ReturnType<SourcesStore["getSources"]>>;
let file: Uint8Array | null;
let deps: Deps;
let calls: string[];

beforeEach(() => {
  calls = [];
  active = false;
  draft = { id: "c1", playbookSlug: "student-exam", playbookVersion: 1, goal: GOAL };
  state = { connections: [], materials: [], roadmap: [], placementDone: false };
  file = new Uint8Array([1]);
  const profile: Profile = {
    displayName: null,
    timezone: "Asia/Ho_Chi_Minh",
    ageConfirmed: true,
    locale: "vi",
  };
  const store: ProfileStore = {
    getProfile: async () => profile,
    saveProfile: async () => {},
    hasActiveContract: async () => active,
  };
  const onboarding: OnboardingStore = {
    getDraft: async () => draft,
    startDraft: async () => {
      throw new Error("unused");
    },
    saveGoal: async (_u, id, goal) => {
      if (draft?.id !== id) return false;
      draft = { ...draft, goal };
      state.roadmap = [];
      return true;
    },
  };
  const sources: SourcesStore = {
    getSources: async () => structuredClone(state),
    saveConnection: async (_u, connection) => {
      state.connections = [
        ...state.connections.filter((c) => c.provider !== connection.provider),
        connection,
      ];
    },
    addMaterial: async (_u, _d, input) => {
      const material = { id: "m1", path: `${USER}/c1/m1.pdf`, pageCount: null, outline: null };
      state.materials.push({ ...material, ...input });
      return { id: material.id, path: material.path, token: "signed" };
    },
    readMaterial: async () => file,
    saveOutline: async (_u, id, saved) => {
      const material = state.materials.find((m) => m.id === id);
      if (material === undefined) return false;
      Object.assign(material, { outline: saved.outline, pageCount: saved.pageCount });
      return true;
    },
    removeMaterial: async (_u, material) => {
      state.materials = state.materials.filter((m) => m.id !== material.id);
    },
    saveRoadmap: async (_u, _d, weeks) => {
      state.roadmap = weeks;
      return true;
    },
    clearRoadmap: async () => {
      state.roadmap = [];
    },
  };
  deps = {
    ...step3,
    placements: {
      ...step3.placements,
      deletePlacement: async () => {
        state.placementDone = false;
      },
    },
    allowedOrigin: "http://localhost:5173",
    verifyToken: async (t) => (t === "good" ? USER : null),
    store,
    onboarding,
    sources,
    now: () => NOW,
    newCode: () => "uncooked-ab12cd34",
    normalizeGoal: async () => {
      throw new Error("unused");
    },
    leetcodeProfile: async (name) => ({ username: name.toUpperCase(), aboutMe: null }),
    githubUsername: async () => null,
    publicRepo: async (name) => ({ fullName: name }),
    readPdf: async () => ({ ok: true, pages: ["Chương 1. Giới hạn của dãy số".repeat(5), "x"] }),
    outlineMaterial: async () => {
      calls.push("outline");
      return { value: RAW, model: "m", promptVersion: "material-outline@1" };
    },
    planRoadmap: async () => {
      calls.push("roadmap");
      return { value: ROADMAP, model: "m", promptVersion: "roadmap@1" };
    },
  };
});

async function request(method: string, path: string, body?: unknown) {
  const res = await createApp(deps).request(`/onboarding${path}`, {
    method,
    headers: { Authorization: "Bearer good", "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}
const outlined = () => ({
  id: "m1",
  title: "Sách",
  path: `${USER}/c1/m1.pdf`,
  domains: [],
  pageCount: 2,
  outline: { chapters: [{ id: "m1:1", title: "Giới hạn", topics: [], pages: null }] },
});

describe("PUT /onboarding/goal", () => {
  const { source: _s, confirmed: _c, ...edited } = GOAL;

  it("ONB-03: saves the user's edit as confirmed, keeps the AI source, drops the old roadmap", async () => {
    if (draft) draft.goal = { ...GOAL, confirmed: false };
    state.roadmap = [{ weekIndex: 0, title: "cũ", items: ["x"], chapterIds: [] }];
    const res = await request("PUT", "/goal", { ...edited, target: "8/10 điểm" });
    expect(res.status).toBe(200);
    expect(draft?.goal).toEqual({ ...GOAL, target: "8/10 điểm", confirmed: true });
    expect(state.roadmap).toEqual([]);
  });

  it("ONB-03: refuses an incomplete edit, a bad deadline and a draft without a goal", async () => {
    expect(await request("PUT", "/goal", { ...edited, metric: " " })).toEqual({
      status: 422,
      body: { error: "GOAL_INCOMPLETE" },
    });
    expect((await request("PUT", "/goal", { ...edited, deadline: "2026-12-27" })).body).toEqual({
      error: "DEADLINE_TOO_SOON",
    });
    if (draft) draft.goal = null;
    expect(await request("PUT", "/goal", edited)).toEqual({
      status: 409,
      body: { error: "NO_GOAL" },
    });
  });
});

describe("access to step 3", () => {
  it("ONB-03: needs a confirmed goal, a draft and no active contract", async () => {
    if (draft) draft.goal = { ...GOAL, confirmed: false };
    expect((await request("GET", "/sources")).body).toEqual({ error: "GOAL_NOT_CONFIRMED" });
    draft = null;
    expect((await request("GET", "/sources")).body).toEqual({ error: "NO_DRAFT" });
    active = true;
    expect((await request("POST", "/roadmap")).body).toEqual({ error: "CONTRACT_ACTIVE" });
  });

  it("needs a signed-in user", async () => {
    const res = await createApp(deps).request("/onboarding/sources");
    expect(res.status).toBe(401);
  });

  it("ONB-04: lists what is missing and never exposes storage paths", async () => {
    state.materials = [{ ...outlined(), outline: null }];
    const res = await request("GET", "/sources");
    expect(res.body).toMatchObject({ step: "sources", missing: ["materials"] });
    expect(JSON.stringify(res.body)).not.toContain(".pdf");
  });
});

describe("LeetCode connection", () => {
  beforeEach(() => {
    if (draft) draft.playbookSlug = "dev-leetcode";
  });

  it("ONB-06: issues a code, then verifies it in About Me", async () => {
    const start = await request("POST", "/connections/leetcode", { username: "alice" });
    expect(start.body).toMatchObject({
      connections: [
        { provider: "leetcode", username: "ALICE", verified: false, code: "uncooked-ab12cd34" },
      ],
      missing: ["leetcode"],
    });
    expect(await request("POST", "/connections/leetcode/verify")).toEqual({
      status: 422,
      body: { error: "CODE_NOT_FOUND" },
    });
    deps.leetcodeProfile = async () => ({ username: "ALICE", aboutMe: "hi uncooked-ab12cd34" });
    const done = await request("POST", "/connections/leetcode/verify");
    expect(done.body).toMatchObject({
      connections: [{ username: "ALICE", verified: true, code: null }],
      missing: [],
    });
  });

  it("ONB-06: another username loses the verification, the same one keeps it", async () => {
    state.connections = [
      { provider: "leetcode", username: "ALICE", verified: true, code: null, repo: null },
    ];
    await request("POST", "/connections/leetcode", { username: "alice" });
    expect(state.connections[0]).toMatchObject({ username: "ALICE", verified: true });
    await request("POST", "/connections/leetcode", { username: "bob" });
    expect(state.connections[0]).toMatchObject({ username: "BOB", verified: false });
  });

  it("keeps a pending code when the same name is sent again", async () => {
    await request("POST", "/connections/leetcode", { username: "alice" });
    deps.newCode = () => "uncooked-other";
    await request("POST", "/connections/leetcode", { username: "alice" });
    expect(state.connections[0]?.code).toBe("uncooked-ab12cd34");
  });

  it("reports unknown users, bad names and an unreachable LeetCode without changing state", async () => {
    expect((await request("POST", "/connections/leetcode", { username: "a b" })).status).toBe(400);
    expect((await request("POST", "/connections/leetcode/verify")).body).toEqual({
      error: "NO_CONNECTION",
    });
    deps.leetcodeProfile = async () => null;
    expect((await request("POST", "/connections/leetcode", { username: "x" })).body).toEqual({
      error: "LEETCODE_USER_NOT_FOUND",
    });
    deps.leetcodeProfile = async () => {
      throw new ExternalApiError("leetcode", "HTTP 403");
    };
    expect(await request("POST", "/connections/leetcode", { username: "x" })).toEqual({
      status: 503,
      body: { error: "LEETCODE_UNAVAILABLE" },
    });
    expect(state.connections).toEqual([]);
  });
});

describe("GitHub connection", () => {
  beforeEach(() => {
    if (draft) draft.playbookSlug = "dev-ai-oss";
  });

  it("takes the username from the linked identity, then needs a public repo (ONB-04)", async () => {
    expect((await request("POST", "/connections/github")).body).toEqual({
      error: "GITHUB_NOT_LINKED",
    });
    expect((await request("PUT", "/connections/github/repo", { repo: "a/b" })).body).toEqual({
      error: "NO_CONNECTION",
    });
    deps.githubUsername = async () => "alice";
    expect((await request("POST", "/connections/github")).body).toMatchObject({
      connections: [{ provider: "github", username: "alice", verified: true, repo: null }],
      missing: ["repo"],
    });
    const repo = await request("PUT", "/connections/github/repo", {
      repo: "https://github.com/alice/log.git",
    });
    expect(repo.body).toMatchObject({ connections: [{ repo: "alice/log" }], missing: [] });
  });

  it("refuses malformed, missing and private repos", async () => {
    deps.githubUsername = async () => "alice";
    await request("POST", "/connections/github");
    for (const repo of ["alice", "alice/..", "a/b/c", "https://evil.test/a/b"]) {
      expect((await request("PUT", "/connections/github/repo", { repo })).status).toBe(400);
    }
    deps.publicRepo = async () => null;
    expect((await request("PUT", "/connections/github/repo", { repo: "alice/x" })).body).toEqual({
      error: "REPO_NOT_FOUND",
    });
  });
});

describe("the limit of AI calls", () => {
  beforeEach(() => {
    deps.aiCalls = { take: async () => false };
  });

  it("ONB-18: past the limit no file is outlined and no roadmap is written", async () => {
    await request("POST", "/materials", { title: "Giải tích 1", size: 1000, domains: [] });
    for (const path of ["/materials/m1/outline", "/roadmap"]) {
      if (path === "/roadmap") state.materials = [outlined()];
      expect(await request("POST", path)).toEqual({ status: 429, body: { error: "AI_LIMIT" } });
    }
    expect(calls).toEqual([]);
    expect(state.roadmap).toEqual([]);
  });

  it("ONB-18: a file that already has its outline needs no call", async () => {
    state.materials = [outlined()];
    expect((await request("POST", "/materials/m1/outline")).status).toBe(200);
  });
});

describe("materials", () => {
  const input = { title: "Giải tích 1", size: 1000, domains: ["ToanMath.com"] };

  it("issues an upload, outlines the file and clears an older roadmap", async () => {
    const created = await request("POST", "/materials", input);
    expect(created.status).toBe(200);
    expect(created.body).toMatchObject({
      materialId: "m1",
      upload: { path: `${USER}/c1/m1.pdf`, token: "signed" },
    });
    expect(state.materials[0]?.domains).toEqual(["toanmath.com"]);
    state.roadmap = [{ weekIndex: 0, title: "cũ", items: ["x"], chapterIds: [] }];
    const res = await request("POST", "/materials/m1/outline");
    expect(res.body).toMatchObject({
      missing: [],
      roadmap: [],
      materials: [
        { id: "m1", pageCount: 2, outline: { chapters: [{ id: "m1:1", pages: [1, 2] }] } },
      ],
    });
    await request("POST", "/materials/m1/outline");
    expect(calls).toEqual(["outline"]);
  });

  it("refuses oversized files, bad domains, a sixth file and playbooks without materials", async () => {
    expect(
      (await request("POST", "/materials", { ...input, size: 11 * 1024 * 1024 })).body,
    ).toEqual({ error: "MATERIAL_TOO_LARGE" });
    expect(
      (await request("POST", "/materials", { ...input, domains: ["https://a.b/c"] })).status,
    ).toBe(400);
    state.materials = Array.from({ length: 5 }, outlined);
    expect((await request("POST", "/materials", input)).body).toEqual({
      error: "TOO_MANY_MATERIALS",
    });
    if (draft) draft.playbookSlug = "dev-leetcode";
    expect((await request("POST", "/materials", input)).body).toEqual({
      error: "MATERIALS_NOT_ACCEPTED",
    });
  });

  it("another user's or draft's material is not found", async () => {
    expect(await request("POST", "/materials/other/outline")).toEqual({
      status: 404,
      body: { error: "MATERIAL_NOT_FOUND" },
    });
    expect((await request("DELETE", "/materials/other")).status).toBe(404);
  });

  it("explains files it cannot use, without calling the AI", async () => {
    state.materials = [{ ...outlined(), outline: null }];
    file = null;
    expect((await request("POST", "/materials/m1/outline")).body).toEqual({
      error: "MATERIAL_NOT_UPLOADED",
    });
    file = new Uint8Array([1]);
    deps.readPdf = async () => ({ ok: false, code: "MATERIAL_UNREADABLE" });
    expect(await request("POST", "/materials/m1/outline")).toEqual({
      status: 422,
      body: { error: "MATERIAL_UNREADABLE" },
    });
    deps.readPdf = async () => ({ ok: true, pages: ["", " \n "] });
    expect((await request("POST", "/materials/m1/outline")).body).toEqual({
      error: "MATERIAL_NO_TEXT",
    });
    expect(calls).toEqual([]);
  });

  it("answers 503 when the AI is down and leaves the material to retry or delete", async () => {
    state.materials = [{ ...outlined(), outline: null }];
    deps.outlineMaterial = async () => {
      throw new AiUnavailableError([]);
    };
    expect(await request("POST", "/materials/m1/outline")).toEqual({
      status: 503,
      body: { error: "AI_UNAVAILABLE" },
    });
    expect((await request("DELETE", "/materials/m1")).body).toMatchObject({ materials: [] });
  });
});

describe("POST /onboarding/roadmap", () => {
  it("ONB-05: lays the phases out over the weeks to the deadline and finishes step 3", async () => {
    state.materials = [outlined()];
    const res = await request("POST", "/roadmap");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ step: "placement" });
    expect(state.roadmap.map((w) => [w.weekIndex, w.title])).toEqual([
      [0, "Nền"],
      [1, "Nền"],
      [2, "Ôn"],
      [3, "Ôn"],
    ]);
  });

  it("ONB-04: refuses while sources are missing, without calling the AI", async () => {
    expect(await request("POST", "/roadmap")).toEqual({
      status: 422,
      body: { error: "SOURCES_INCOMPLETE" },
    });
    expect(calls).toEqual([]);
  });

  it("ONB-05: refuses once the deadline has come, without calling the AI", async () => {
    state.materials = [outlined()];
    deps.now = () => "2027-01-23T02:00:00.000Z";
    expect(await request("POST", "/roadmap")).toEqual({
      status: 422,
      body: { error: "DEADLINE_PASSED" },
    });
    expect(calls).toEqual([]);
  });

  it("removes the roadmap again when the goal changes while it is being saved", async () => {
    state.materials = [outlined()];
    const save = deps.sources.saveRoadmap;
    deps.sources.saveRoadmap = async (...args) => {
      await save(...args);
      if (draft) draft = { ...draft, goal: { ...GOAL, target: "9/10" } };
      return true;
    };
    expect((await request("POST", "/roadmap")).body).toEqual({ error: "DRAFT_CHANGED" });
    expect(state.roadmap).toEqual([]);
  });

  it("answers DRAFT_CHANGED when the draft was signed or replaced before the save", async () => {
    state.materials = [outlined()];
    deps.sources.saveRoadmap = async () => false;
    expect((await request("POST", "/roadmap")).body).toEqual({ error: "DRAFT_CHANGED" });
  });

  it("does not save a roadmap for a goal or materials that changed meanwhile", async () => {
    state.materials = [outlined()];
    const plan = deps.planRoadmap;
    deps.planRoadmap = async (input) => {
      if (draft) draft = { ...draft, goal: { ...GOAL, target: "9/10" } };
      return plan(input);
    };
    expect(await request("POST", "/roadmap")).toEqual({
      status: 409,
      body: { error: "DRAFT_CHANGED" },
    });
    deps.planRoadmap = async (input) => {
      state.materials = [];
      return plan(input);
    };
    expect((await request("POST", "/roadmap")).body).toEqual({ error: "DRAFT_CHANGED" });
    expect(state.roadmap).toEqual([]);
  });
});

describe("ONB-07: what removes the placement", () => {
  beforeEach(() => {
    state.placementDone = true;
  });

  it("ONB-07: another LeetCode account does, the same one does not", async () => {
    if (draft) draft = { ...draft, playbookSlug: "dev-leetcode" };
    state.connections = [
      { provider: "leetcode", username: "ALICE", verified: true, code: null, repo: null },
    ];
    await request("POST", "/connections/leetcode", { username: "alice" });
    expect(state.placementDone).toBe(true);
    await request("POST", "/connections/leetcode", { username: "bob" });
    expect(state.placementDone).toBe(false);
  });

  it("ONB-07: reading new material does", async () => {
    state.materials = [{ ...outlined(), outline: null }];
    expect((await request("POST", "/materials/m1/outline")).status).toBe(200);
    expect(state.placementDone).toBe(false);
  });

  it("ONB-07: removing outlined material does, rebuilding the roadmap does not", async () => {
    state.materials = [outlined()];
    expect((await request("POST", "/roadmap")).body).toMatchObject({ step: "schedule" });
    expect(state.placementDone).toBe(true);
    await request("DELETE", "/materials/m1");
    expect(state.placementDone).toBe(false);
  });
});
