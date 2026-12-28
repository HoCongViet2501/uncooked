import type { Profile } from "@repo/core";
import { commitmentSentence } from "@repo/voice";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp, type Deps } from "./app";
import type { DraftSchedule } from "./schedule-store";
import type { Blocklist, SignRequest } from "./signing-store";
import type { SourcesStore } from "./sources-store";
import type { Draft } from "./store";
import { step3 } from "./test-stubs";

const USER = "00000000-0000-0000-0000-00000000000a";
const VIDEO = { blockMode: "blacklist", presets: ["video"], custom: [], whitelist: [] };

let draft: Draft | null;
let state: Awaited<ReturnType<SourcesStore["getSources"]>>;
let schedule: DraftSchedule;
let blocklist: Blocklist | null;
let devices: { incognitoAllowed: boolean; lastSyncAt: string | null }[];
let signed: SignRequest[];
let active: boolean;
let now: string;
let deps: Deps;

beforeEach(() => {
  now = "2027-01-03T03:00:00.000Z"; // Sunday 10:00 in Vietnam
  signed = [];
  active = false;
  blocklist = null;
  devices = [{ incognitoAllowed: true, lastSyncAt: now }];
  schedule = {
    windows: ([1, 2, 3, 4, 5] as const).map((weekday) => ({
      id: `w${weekday}`,
      weekday,
      start: "20:00",
      end: "22:00",
    })),
    protectedBlocks: [],
    estimate: { minHours: 30, maxHours: 40, why: "w", model: "m", promptVersion: "p" },
  };
  draft = {
    id: "c1",
    playbookSlug: "student-exam",
    playbookVersion: 1,
    goal: {
      statement: "Đạt 8/10 Giải tích",
      metric: "điểm",
      target: "8/10",
      deadline: "2027-01-31",
      assumptions: [],
      confirmed: true,
      source: { model: "m", promptVersion: "p" },
    },
  };
  state = {
    connections: [],
    materials: [
      {
        id: "m1",
        title: "Giáo trình",
        path: "p",
        domains: ["ocw.mit.edu", "m.youtube.com"],
        pageCount: 10,
        outline: { chapters: [{ id: "m1-1", title: "Giới hạn", topics: [], pages: null }] },
      } as unknown as (typeof state)["materials"][number],
    ],
    roadmap: ["A", "B"].map((title, weekIndex) => ({
      weekIndex,
      title,
      items: [],
      chapterIds: [],
    })),
    placementDone: true,
  };
  const profile: Profile = {
    displayName: null,
    timezone: "Asia/Ho_Chi_Minh",
    ageConfirmed: true,
    locale: "vi",
  };
  deps = {
    ...step3,
    allowedOrigin: "https://uncooked.app",
    verifyToken: async (t) => (t === "good" ? USER : null),
    store: {
      getProfile: async () => profile,
      saveProfile: async () => {},
      hasActiveContract: async () => active,
    },
    onboarding: {
      getDraft: async () => draft,
      startDraft: async () => {
        throw new Error("unused");
      },
      saveGoal: async () => true,
    },
    sources: {
      ...step3.sources,
      getSources: async () => structuredClone(state),
      addMaterial: async () => ({ id: "m2", path: "p", token: "t" }),
    },
    placements: {
      ...step3.placements,
      getPlacement: async () => ({
        id: "p1",
        startedAt: now,
        items: { type: "quiz", minutes: 10, questions: [] },
        result: { level: "beginner", weakAreas: [], correct: 2, total: 10 },
      }),
    },
    schedules: { ...step3.schedules, getSchedule: async () => structuredClone(schedule) },
    signing: {
      getBlocklist: async () => structuredClone(blocklist),
      saveBlocklist: async (_u, _d, input) => {
        blocklist = input;
        return true;
      },
      // Seen just now, whatever day the test is on.
      getDevices: async () =>
        devices.map((d) => ({ ...d, lastSyncAt: d.lastSyncAt === null ? null : now })),
      sign: async (_u, _d, input) => {
        signed.push(input);
        active = true;
        draft = null;
        return true;
      },
    },
    normalizeGoal: async () => {
      throw new Error("unused");
    },
    now: () => now,
  };
});

async function request(method: string, path: string, body?: unknown) {
  const res = await createApp(deps).request(path, {
    method,
    headers: { Authorization: "Bearer good", "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}
const save = (body: unknown = VIDEO) => request("PUT", "/onboarding/blocking", body);
const summary = () => request("GET", "/onboarding/sign");
const sign = (version: unknown, sentence = commitmentSentence("vi")) =>
  request("POST", "/onboarding/sign", { version, sentence });
const step = async () => ((await request("GET", "/me")).body.onboarding as { step: string }).step;

describe("blocklist", () => {
  it("ONB-14: needs an accepted schedule", async () => {
    schedule.windows = [];
    for (const res of [await request("GET", "/onboarding/blocking"), await save()])
      expect(res).toEqual({ status: 409, body: { error: "SCHEDULE_REQUIRED" } });
  });

  it("ONB-14: saves presets with own domains and moves on to signing", async () => {
    expect(await step()).toBe("blocking");
    const res = await save({ ...VIDEO, custom: [" 9GAG.com ", "9gag.com"] });
    expect(res.status).toBe(200);
    expect(blocklist).toEqual({ ...VIDEO, custom: ["9gag.com"] });
    expect(res.body).toMatchObject({ step: "sign", presets: ["video"], extension: "ready" });
    expect(await step()).toBe("sign");
  });

  it("ONB-14: a whitelist is stored only in whitelist mode", async () => {
    await save({ ...VIDEO, whitelist: ["github.com"] });
    expect(blocklist?.whitelist).toEqual([]);
    await save({ ...VIDEO, blockMode: "whitelist", whitelist: ["github.com"] });
    expect(blocklist?.whitelist).toEqual(["github.com"]);
  });

  it("ONB-14, ENF-19: refuses lists core does not accept and malformed bodies", async () => {
    for (const [body, code] of [
      [{ ...VIDEO, presets: [] }, "BLACKLIST_REQUIRED"],
      [{ ...VIDEO, presets: ["cats"] }, "UNKNOWN_PRESET"],
      [{ ...VIDEO, custom: ["uncooked.app"] }, "APP_DOMAIN"],
      [{ ...VIDEO, blockMode: "whitelist" }, "WHITELIST_REQUIRED"],
      [{ ...VIDEO, blockMode: "whitelist", whitelist: ["m.youtube.com"] }, "DOMAIN_CONFLICT"],
    ] as const)
      expect(await save(body)).toEqual({ status: 422, body: { error: code } });
    for (const body of [{ ...VIDEO, custom: ["https://x.com/a"] }, { presets: ["video"] }, null])
      expect((await save(body)).status).toBe(400);
    expect(blocklist).toBeNull();
  });

  it("ONB-15: shows study domains that the list closes, and step 3 refuses new ones", async () => {
    expect((await save()).body.blockedStudyDomains).toEqual(["m.youtube.com"]);
    const add = (domains: string[]) =>
      request("POST", "/onboarding/materials", { title: "Video", size: 10, domains });
    expect(await add(["youtube.com"])).toEqual({ status: 422, body: { error: "DOMAIN_BLOCKED" } });
    expect((await add(["ocw.mit.edu"])).status).toBe(200);
  });

  it("ONB-14: a saved list that breaks a newer rule has to be saved again", async () => {
    blocklist = { ...VIDEO, blockMode: "whitelist", whitelist: ["m.youtube.com"] };
    expect(await step()).toBe("blocking");
    expect((await request("GET", "/onboarding/blocking")).body.step).toBe("blocking");
  });

  it("ONB-16: signing waits for the extension and its incognito permission", async () => {
    await save();
    for (const [found, code] of [
      [[], "EXTENSION_REQUIRED"],
      [[{ incognitoAllowed: false, lastSyncAt: now }], "INCOGNITO_REQUIRED"],
      [[{ incognitoAllowed: true, lastSyncAt: null }], "EXTENSION_REQUIRED"],
    ] as const) {
      devices = [...found];
      expect((await request("GET", "/onboarding/blocking")).body).toMatchObject({
        step: "blocking",
        extension: code,
      });
      expect(await summary()).toEqual({ status: 409, body: { error: "NOT_READY_TO_SIGN" } });
    }
  });
});

describe("signing", () => {
  beforeEach(() => {
    blocklist = { ...VIDEO, blockMode: "blacklist" };
  });

  it("ONB-17: the summary has everything the user agrees to", async () => {
    const { status, body } = await summary();
    expect(status).toBe(200);
    expect(body).toMatchObject({
      goal: { statement: "Đạt 8/10 Giải tích", deadline: "2027-01-31" },
      level: "beginner",
      timezone: "Asia/Ho_Chi_Minh",
      firstDay: "2027-01-04",
      tasksPerWeek: 10,
      budgetMin: 60,
      blocklist: { presets: ["video"] },
      blockedStudyDomains: ["m.youtube.com"],
      sentence: commitmentSentence("vi"),
    });
    expect(body.version).toMatch(/^[0-9a-f]{64}$/);
    expect((await summary()).body.version).toBe(body.version);
  });

  it("ONB-17: signs with the level, the weeks left and a plan for tomorrow", async () => {
    const { version } = (await summary()).body;
    expect(await sign(version)).toEqual({ status: 200, body: { contractId: "c1" } });
    expect(signed).toHaveLength(1);
    expect(signed[0]).toMatchObject({
      read: { deadline: "2027-01-31", windowIds: ["w1", "w2", "w3", "w4", "w5"], ...VIDEO },
      terms: {
        signedAt: now,
        level: "beginner",
        sentence: commitmentSentence("vi"),
        budgetMin: 60,
      },
      day: { date: "2027-01-04", quota: 2, planAfter: now },
    });
    expect(signed[0]?.weeks.map((w) => w.title)).toEqual(["A", "A", "B", "B"]);
    // The second click finds the contract.
    expect(await sign(version)).toEqual({ status: 409, body: { error: "CONTRACT_ACTIVE" } });
    expect(signed).toHaveLength(1);
  });

  it("ONB-17: refuses terms that changed after the user read them", async () => {
    const { version } = (await summary()).body;
    const changes: (() => void)[] = [
      () => {
        blocklist = { ...VIDEO, blockMode: "blacklist", custom: ["9gag.com"] };
      },
      () => {
        schedule.protectedBlocks = [{ weekday: 1, start: "12:00", end: "13:00", label: null }];
      },
      () => {
        if (draft?.goal) draft.goal.target = "9/10";
      },
      () => {
        const first = state.roadmap[0];
        if (first) first.items = ["Học lại từ đầu"];
      },
      () => {
        now = "2027-01-03T17:30:00.000Z"; // past midnight: another first day
      },
    ];
    let last = version;
    for (const change of changes) {
      change();
      expect(await sign(last)).toEqual({ status: 409, body: { error: "SUMMARY_CHANGED" } });
      last = (await summary()).body.version;
    }
    expect(signed).toEqual([]);
  });

  it("ONB-17: refuses a wrong sentence and a plan that is no longer feasible", async () => {
    const { version } = (await summary()).body;
    expect(await sign(version, "ký")).toEqual({
      status: 422,
      body: { error: "SENTENCE_MISMATCH" },
    });
    now = "2027-01-20T03:00:00.000Z";
    expect(await sign(version)).toEqual({ status: 409, body: { error: "NOT_READY_TO_SIGN" } });
    expect(await step()).toBe("schedule");
  });

  it("ONB-17: a change between the check and the write is not signed", async () => {
    const { version } = (await summary()).body;
    deps.signing = { ...deps.signing, sign: async () => false };
    expect(await sign(version)).toEqual({ status: 409, body: { error: "SUMMARY_CHANGED" } });
  });
});
