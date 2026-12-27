import { AiUnavailableError } from "@repo/ai";
import type { Profile } from "@repo/core";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp, type Deps } from "./app";
import type { DraftSchedule, ScheduleStore } from "./schedule-store";
import type { RoadmapWeek, SourcesStore } from "./sources-store";
import type { Draft } from "./store";
import { step3 } from "./test-stubs";

const USER = "00000000-0000-0000-0000-00000000000a";
const NOW = "2027-01-03T03:00:00.000Z"; // Sunday 10:00 in Vietnam
const week = (weekIndex: number, title: string): RoadmapWeek => ({
  weekIndex,
  title,
  items: [`Xong ${title}`],
  chapterIds: [],
});
const EVENINGS = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, start: "20:00", end: "22:00" }));
const ESTIMATE = { minHours: 30, maxHours: 40, why: "12 chương" };
const SOURCE = { model: "m", promptVersion: "feasibility@1" };

let draft: Draft;
let state: Awaited<ReturnType<SourcesStore["getSources"]>>;
let schedule: DraftSchedule;
let placementId: string | null;
let now: string;
let deps: Deps;
let prompts: unknown[];

beforeEach(() => {
  now = NOW;
  prompts = [];
  placementId = "p1";
  schedule = { windows: [], protectedBlocks: [], estimate: null };
  draft = {
    id: "c1",
    playbookSlug: "dev-ai-oss",
    playbookVersion: 1,
    goal: {
      statement: "Ghi chú 40 model",
      metric: "ghi chú",
      target: "40",
      deadline: "2027-01-31",
      assumptions: ["Đã biết git"],
      confirmed: true,
      source: { model: "m", promptVersion: "goal-normalize@3" },
    },
  };
  state = {
    connections: [{ provider: "github", username: "u", verified: true, code: null, repo: "u/log" }],
    materials: [],
    roadmap: [week(0, "A"), week(1, "A"), week(2, "B"), week(3, "C")],
    placementDone: true,
  };
  const profile: Profile = {
    displayName: null,
    timezone: "Asia/Ho_Chi_Minh",
    ageConfirmed: true,
    locale: "vi",
  };
  const schedules: ScheduleStore = {
    getSchedule: async () => structuredClone(schedule),
    saveSchedule: async (_u, _d, input) => {
      schedule = {
        ...schedule,
        windows: input.windows.map((w, i) => ({ ...w, id: `w${i}` })),
        protectedBlocks: input.protectedBlocks,
      };
      return true;
    },
    saveEstimate: async (_u, id, estimate) => {
      if (placementId !== id || schedule.estimate !== null) return false;
      schedule.estimate = estimate;
      return true;
    },
    extendDeadline: async (_u, _d, from, to, weeks) => {
      if (draft.goal === null || draft.goal.deadline !== from) return false;
      draft = { ...draft, goal: { ...draft.goal, deadline: to } };
      state.roadmap = weeks;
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
    placements: {
      ...step3.placements,
      getPlacement: async () =>
        placementId === null
          ? null
          : {
              id: placementId,
              startedAt: NOW,
              items: { type: "quiz", minutes: 10, questions: [] },
              result: { level: "beginner", weakAreas: ["Đánh giá model"], correct: 2, total: 10 },
            },
    },
    schedules,
    estimateHours: async (input) => {
      prompts.push(input);
      return { value: ESTIMATE, ...SOURCE };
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
const save = (windows: unknown = EVENINGS, protectedBlocks: unknown = []) =>
  request("PUT", "/onboarding/schedule", { windows, protectedBlocks });
const estimate = () => request("POST", "/onboarding/schedule/estimate");
const step = async () => ((await request("GET", "/me")).body.onboarding as { step: string }).step;

describe("saving the schedule", () => {
  it("ONB-11: is refused before the placement is done", async () => {
    state.placementDone = false;
    for (const res of [
      await request("GET", "/onboarding/schedule"),
      await save(),
      await estimate(),
      await request("PUT", "/onboarding/schedule/deadline", { deadline: "2027-03-01" }),
    ])
      expect(res).toEqual({ status: 409, body: { error: "PLACEMENT_REQUIRED" } });
    expect(schedule.windows).toEqual([]);
  });

  it("ONB-11: stores windows and splits sleep at midnight", async () => {
    const res = await save(EVENINGS, [{ weekday: 7, start: "23:00", end: "06:00", label: "Ngủ" }]);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      step: "schedule",
      timezone: "Asia/Ho_Chi_Minh",
      tasksPerHour: 1,
      deadline: "2027-01-31",
      windows: EVENINGS,
      protectedBlocks: [
        { weekday: 7, start: "23:00", end: "24:00", label: "Ngủ" },
        { weekday: 1, start: "00:00", end: "06:00", label: "Ngủ" },
      ],
      estimate: null,
      assessment: null,
    });
  });

  it("ONB-11: refuses an empty, invalid or overlapping schedule and keeps the old one", async () => {
    await save();
    const cases: [unknown, unknown, number, string][] = [
      [[], [], 422, "SCHEDULE_EMPTY"],
      [[{ weekday: 1, start: "20:00", end: "20:10" }], [], 422, "WINDOW_TOO_SHORT"],
      [
        EVENINGS,
        [{ weekday: 1, start: "21:00", end: "23:00", label: null }],
        422,
        "OVERLAPS_PROTECTED",
      ],
      [EVENINGS, [{ weekday: 1, start: "21:00", end: "21:00", label: null }], 422, "INVALID_TIME"],
      [[{ weekday: 9, start: "20:00", end: "22:00" }], [], 400, "INVALID_BODY"],
      [[{ weekday: 1, start: "8pm", end: "22:00" }], [], 400, "INVALID_BODY"],
      ["x", [], 400, "INVALID_BODY"],
    ];
    for (const [windows, blocks, status, error] of cases)
      expect(await save(windows, blocks)).toEqual({ status, body: { error } });
    expect(schedule.windows).toHaveLength(5);
  });

  it("answers DRAFT_CHANGED when the draft is gone", async () => {
    deps.schedules = { ...deps.schedules, saveSchedule: async () => false };
    expect(await save()).toEqual({ status: 409, body: { error: "DRAFT_CHANGED" } });
  });
});

describe("feasibility", () => {
  it("ONB-12: an accepted schedule moves the draft to blocking", async () => {
    await save();
    expect(await step()).toBe("schedule");
    const res = await estimate();
    expect(res.body).toMatchObject({
      step: "blocking",
      estimate: ESTIMATE,
      assessment: { verdict: "ok", reason: null, shortHours: 0, feasibleDeadline: null },
    });
    expect(JSON.stringify(res.body)).not.toContain("promptVersion");
    expect(schedule.estimate).toEqual({ ...ESTIMATE, ...SOURCE });
    expect(await step()).toBe("blocking");
  });

  it("ONB-12: the model gets the level and the phases, never the deadline or the schedule", async () => {
    await save();
    await estimate();
    expect(prompts).toEqual([
      expect.objectContaining({
        goal: {
          statement: "Ghi chú 40 model",
          metric: "ghi chú",
          target: "40",
          assumptions: ["Đã biết git"],
        },
        level: "beginner",
        weakAreas: ["Đánh giá model"],
        phases: ["A", "B", "C"],
      }),
    ]);
    expect(JSON.stringify(prompts)).not.toMatch(/2027-01-31|20:00/);
  });

  it("ONB-12: a smaller schedule is judged by the same estimate, without a new AI call", async () => {
    await save();
    await estimate();
    const res = await save([{ weekday: 1, start: "20:00", end: "21:00" }]);
    expect(res.body).toMatchObject({
      step: "schedule",
      estimate: ESTIMATE,
      assessment: { verdict: "reject", reason: "INSUFFICIENT_HOURS" },
    });
    await estimate();
    expect(prompts).toHaveLength(1);
    expect(await step()).toBe("schedule");
  });

  it("ONB-18: past the limit nothing is estimated; an estimate that exists is shown", async () => {
    await save();
    deps.aiCalls = { take: async () => false };
    expect(await estimate()).toEqual({ status: 429, body: { error: "AI_LIMIT" } });
    expect(prompts).toEqual([]);
    schedule.estimate = { ...ESTIMATE, ...SOURCE };
    expect((await estimate()).body).toMatchObject({ estimate: ESTIMATE });
  });

  it("ONB-12: days that pass count against the plan", async () => {
    await save();
    await estimate();
    now = "2027-01-20T03:00:00.000Z";
    expect(await step()).toBe("schedule");
  });

  it("ONB-12: needs a saved schedule, and keeps it when every model is down", async () => {
    expect(await estimate()).toEqual({ status: 409, body: { error: "SCHEDULE_EMPTY" } });
    await save();
    deps.estimateHours = async () => {
      throw new AiUnavailableError([]);
    };
    expect(await estimate()).toEqual({ status: 503, body: { error: "AI_UNAVAILABLE" } });
    expect((await request("GET", "/onboarding/schedule")).body).toMatchObject({
      windows: EVENINGS,
    });
  });

  it("ONB-12: an estimate for a placement that was replaced meanwhile is not stored", async () => {
    await save();
    deps.estimateHours = async () => {
      placementId = "p2";
      return { value: ESTIMATE, ...SOURCE };
    };
    expect(await estimate()).toEqual({ status: 409, body: { error: "DRAFT_CHANGED" } });
    expect(schedule.estimate).toBeNull();
  });

  it("ONB-12: the first of two tabs decides the estimate", async () => {
    await save();
    deps.estimateHours = async () => {
      schedule.estimate = { ...ESTIMATE, minHours: 31, ...SOURCE };
      return { value: ESTIMATE, ...SOURCE };
    };
    expect((await estimate()).body).toMatchObject({ estimate: { minHours: 31 } });
  });
});

describe("moving the deadline", () => {
  const move = (deadline: unknown) => request("PUT", "/onboarding/schedule/deadline", { deadline });

  it("ONB-13: a later deadline stretches the roadmap and keeps the estimate", async () => {
    await save([{ weekday: 1, start: "20:00", end: "22:00" }]);
    await estimate();
    const res = await move("2027-02-28");
    expect(res.body).toMatchObject({ deadline: "2027-02-28", estimate: ESTIMATE });
    // 56 days from 2027-01-03 are 8 weeks.
    expect(state.roadmap.map((w) => w.title).join("")).toBe("AAAABBCC");
    expect(state.roadmap.map((w) => w.weekIndex)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(prompts).toHaveLength(1);
  });

  it("ONB-13: refuses earlier, same, far or broken dates", async () => {
    for (const [date, status, error] of [
      ["2027-01-31", 422, "DEADLINE_NOT_LATER"],
      ["2029-06-01", 422, "DEADLINE_TOO_FAR"],
      ["2027-02-30", 422, "INVALID_DEADLINE"],
      [5, 400, "INVALID_BODY"],
    ] as const)
      expect(await move(date)).toEqual({ status, body: { error } });
    expect(state.roadmap).toHaveLength(4);
  });

  it("ONB-13: answers DRAFT_CHANGED when another tab changed the deadline first", async () => {
    deps.schedules = { ...deps.schedules, extendDeadline: async () => false };
    expect(await move("2027-02-28")).toEqual({ status: 409, body: { error: "DRAFT_CHANGED" } });
  });
});
