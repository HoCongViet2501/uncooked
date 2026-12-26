import { AiUnavailableError } from "@repo/ai";
import { AI_CHAINS, PLANNER } from "@repo/config";
import type { CoreEvent } from "@repo/core";
import { PLAYBOOKS } from "@repo/playbooks";
import { TEMPLATE_TASK_TYPES } from "@repo/voice";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { parsePlanning, parseSettlement } from "./contract-state";
import type { NewTask, PoolSource, SettlementPatch } from "./engine-store";
import { type PlanDeps, planDay, type WritePlan } from "./plan-day";
import { type RefreshDeps, refreshPools } from "./refresh-pools";
import { runTick } from "./run";
import { settleOpenDay } from "./settle-day";

const CONTRACT = "c1";
const TZ = "Asia/Ho_Chi_Minh";
const T1 = "11111111-1111-4111-8111-111111111111";
const T2 = "22222222-2222-4222-8222-222222222222";

/** Rows as Postgres returns them inside jsonb: offsets instead of "Z". */
const contract = (over: object = {}) => ({
  contractId: CONTRACT,
  userId: "u1",
  revision: 7,
  signedAt: "2026-12-01T03:00:00+00:00",
  playbook: { slug: "dev-leetcode", version: 1 },
  goal: { statement: "70% bài medium", metric: "bài", target: "70%", deadline: "2027-03-31" },
  level: "intermediate",
  deadline: "2027-03-31",
  tasksPerHour: 1.5,
  budgetMin: 60,
  blockMode: "blacklist",
  timezone: TZ,
  locale: "vi",
  blocklist: { presets: ["video"], custom: [], whitelist: [] },
  schedule: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
    id: `w${weekday}`,
    weekday,
    start: "20:00",
    end: "21:30",
  })),
  changes: [],
  timezoneChanges: [],
  ...over,
});
/** Monday 2026-12-07 in Vietnam, one window for two tasks. */
const day = (over: object = {}) => ({
  date: "2026-12-07",
  tz: TZ,
  startsAt: "2026-12-06T17:00:00+00:00",
  endsAt: "2026-12-07T17:00:00+00:00",
  windows: [
    {
      id: "w1",
      start: "20:00",
      end: "21:30",
      startsAt: "2026-12-07T13:00:00.000Z",
      endsAt: "2026-12-07T14:30:00.000Z",
      tasks: 2,
    },
  ],
  quota: 2,
  quotaRef: 2,
  planAfter: "2026-12-06T17:10:00+00:00",
  plannedAt: "2026-12-06T17:11:00+00:00",
  settledAt: null,
  quotaMet: null,
  streakAfter: null,
  ...over,
});
const task = (id: string, over: object = {}) => ({
  id,
  date: "2026-12-07",
  status: "scheduled",
  isDebt: false,
  debtSince: null,
  originTaskId: null,
  cancelReason: null,
  attempts: 0,
  createdAt: "2026-12-06T17:11:00+00:00",
  passedAt: null,
  allowedDomains: [],
  timeboxMin: 35,
  quizVersion: 0,
  submissions: [],
  ...over,
});
const settlement = (over: object = {}) => ({
  ...contract(),
  streak: { current: 3, best: 5 },
  day: day(),
  restDays: [],
  tasks: [task(T1), task(T2)],
  sessions: [],
  unlocks: [],
  appeals: [],
  ...over,
});
const unplanned = { plannedAt: null };
const planning = (over: object = {}) => ({
  ...contract(),
  day: day(unplanned),
  firstDay: "2026-12-02",
  weakAreas: ["graph"],
  roadmap: [{ title: "Đồ thị", items: ["BFS"], chapterIds: [] }],
  materials: [],
  history: [],
  ...over,
});
const POOL = ["a", "b", "c", "d"].map((id, i) => ({
  id: `problem-${id}`,
  title: `Problem ${id.toUpperCase()}`,
  difficulty: "medium" as const,
  tags: i === 0 ? ["graph"] : ["array"],
  detail: "",
}));

let now: string;
let raw: { settlement: object | null; planning: object | null };
let saved: { revision: number; patch: SettlementPatch }[];
let plans: { date: string; quota: number; plannedAt: string; tasks: NewTask[] }[];
let accept: boolean;
let claims: string[];
let pools: Partial<Record<PoolSource, typeof POOL>>;
let events: CoreEvent[];
let writePlan: ReturnType<typeof vi.fn<WritePlan>>;
let deps: PlanDeps;

beforeEach(() => {
  now = "2026-12-06T17:20:00.000Z";
  raw = { settlement: settlement(), planning: planning() };
  saved = [];
  plans = [];
  accept = true;
  claims = [];
  pools = { leetcode_pool: POOL };
  events = [];
  writePlan = vi.fn<WritePlan>(async (input) => ({
    model: "gemini-test",
    promptVersion: "day-plan@1",
    value: {
      tasks: input.offers.slice(0, input.count).map((o) => ({
        candidateId: o.id,
        taskType: o.types[0] ?? "",
        why: "Tag yếu.",
        instructions: input.types[0]?.steps ? ["Đọc trang 3"] : [],
        timeboxMin: 30,
        difficulty: "easy" as const,
        acceptance: input.types[0]?.steps ? ["Có lời giải trên giấy"] : [],
        quiz: [{ question: "Vì sao?", options: ["đúng", "x", "y", "z"], answer: 0 }],
      })),
    },
  }));
  deps = {
    store: {
      dueDays: async () => [],
      loadSettlement: async () =>
        raw.settlement === null ? null : parseSettlement(structuredClone(raw.settlement)),
      saveSettlement: async (_id, revision, patch) => {
        saved.push({ revision, patch });
        return accept;
      },
      loadPlanning: async () =>
        raw.planning === null ? null : parsePlanning(structuredClone(raw.planning)),
      claimPlan: async (_id, date) => {
        claims.push(date);
        return accept;
      },
      savePlan: async (_id, plan) => {
        plans.push(plan);
        return true;
      },
      readPool: async (source) => pools[source] ?? [],
      savePool: async () => {},
    },
    writePlan,
    random: () => 0.999,
    now: () => now,
    emit: (_id, list) => events.push(...list),
    log: () => {},
  };
});

describe("settling a day", () => {
  it("SETTLE-02: stores new debt, the streak and the next day in one write", async () => {
    now = "2026-12-07T17:01:00.000Z";
    expect(await settleOpenDay(deps, CONTRACT)).toBe("settled");
    expect(saved).toHaveLength(1);
    const { revision, patch } = saved[0] ?? { revision: -1, patch: null };
    expect(revision).toBe(7);
    expect(patch?.day).toMatchObject({ date: "2026-12-07", settledAt: now, quotaMet: false });
    expect(patch?.tasks.map((t) => [t.id, t.isDebt, t.debtSince])).toEqual([
      [T1, true, "2026-12-07"],
      [T2, true, "2026-12-07"],
    ]);
    expect(patch?.ledger.map((l) => [l.taskId, l.delta, l.reason])).toEqual([
      [T1, 1, "unfinished"],
      [T2, 1, "unfinished"],
    ]);
    expect(patch?.streak).toEqual({ current: 0, best: 5 });
    expect(patch?.next).toMatchObject({ date: "2026-12-08", quota: 2 });
    expect(events.map((e) => e.type)).toContain("DAY_SETTLED");
  });

  it("sends only the tasks that changed", async () => {
    now = "2026-12-07T17:01:00.000Z";
    raw.settlement = settlement({
      tasks: [task(T1), task(T2, { isDebt: true, debtSince: "2026-12-01", date: "2026-12-01" })],
    });
    await settleOpenDay(deps, CONTRACT);
    expect(saved[0]?.patch.tasks.map((t) => t.id)).toEqual([T1]);
  });

  it("SETTLE-09: a refused write reports nothing", async () => {
    now = "2026-12-07T17:01:00.000Z";
    accept = false;
    expect(await settleOpenDay(deps, CONTRACT)).toBe("changed");
    expect(events).toEqual([]);
  });

  it("SETTLE-07: waits for a pending verdict without writing", async () => {
    now = "2026-12-07T17:01:00.000Z";
    const pending = { attemptNo: 1, submittedAt: "2026-12-07T16:59:00+00:00" };
    raw.settlement = settlement({
      tasks: [
        task(T1, {
          status: "submitted",
          attempts: 1,
          submissions: [{ ...pending, verdict: null, verdictAt: null, verifier: null }],
        }),
      ],
    });
    expect(await settleOpenDay(deps, CONTRACT)).toBe("waiting");
    expect(saved).toEqual([]);
  });

  it("PLAN-12: a day the service missed costs nothing", async () => {
    now = "2026-12-09T03:00:00.000Z";
    raw.settlement = settlement({ day: day(unplanned), tasks: [] });
    await settleOpenDay(deps, CONTRACT);
    expect(saved[0]?.patch).toMatchObject({
      day: { quota: 0, quotaMet: true, streakAfter: 3 },
      ledger: [],
      next: { date: "2026-12-08" },
    });
  });

  it("does nothing for a contract without an open day", async () => {
    raw.settlement = null;
    expect(await settleOpenDay(deps, CONTRACT)).toBe("none");
  });
});

describe("planning a day", () => {
  it("PLAN-06: stores the AI's tasks in the windows of the day", async () => {
    expect(await planDay(deps, CONTRACT)).toBe("planned");
    expect(claims).toEqual(["2026-12-07"]);
    const plan = plans[0];
    expect(plan).toMatchObject({ date: "2026-12-07", quota: 2, plannedAt: now });
    expect(plan?.tasks).toHaveLength(2);
    expect(plan?.tasks[0]).toMatchObject({
      windowId: "w1",
      taskType: "lc_solve",
      candidateId: "problem-a", // the weak tag first
      title: "Giải bài Problem A", // from code, with the real name
      why: "Tag yếu.",
      difficulty: "medium", // LeetCode's own, not the model's
      model: "gemini-test",
      promptVersion: "day-plan@1",
      allowedDomains: ["leetcode.com"],
      verify: [{ type: "leetcode_ac" }, { type: "quiz", questions: 3 }],
    });
    expect(plan?.tasks[0]?.instructions[0]).toBe("Đọc đề và tự viết ràng buộc ra giấy.");
    expect(events).toEqual([{ type: "DAY_PLANNED", date: "2026-12-07", quota: 2 }]);
  });

  it("CLAUDE.md rule 6: answers are stored apart from the questions, in shuffled order", async () => {
    await planDay({ ...deps, random: () => 0 }, CONTRACT);
    const quiz = plans[0]?.tasks[0]?.quiz;
    expect(quiz?.items).toEqual([{ question: "Vì sao?", options: expect.any(Array) }]);
    const [answer] = quiz?.answers ?? [];
    expect(answer).not.toBe(0);
    expect(quiz?.items[0]?.options[answer ?? 0]).toBe("đúng");
  });

  it("gives the planner the week, the results and only short facts", async () => {
    raw.planning = planning({
      history: [
        ["2026-12-05", "passed", true, false],
        ["2026-12-04", "failed", false, false],
        ["2026-12-03", "scheduled", false, true],
        ["2026-12-03", "cancelled", false, false],
        ["2026-11-20", "passed", false, false],
      ].map(([date, status, overtime, isDebt], i) => ({
        taskType: "lc_solve",
        candidateId: `old-${i}`,
        title: `Task ${i}`,
        date,
        status,
        overtime,
        isDebt,
        passedAt: status === "passed" ? `${String(date)}T13:30:00+00:00` : null,
      })),
    });
    await planDay(deps, CONTRACT);
    expect(writePlan.mock.calls[0]?.[0]).toMatchObject({
      count: 2,
      locale: "vi",
      level: "intermediate",
      week: { title: "Đồ thị", objectives: ["BFS"] },
      weakAreas: ["graph"],
      openDebts: 1,
      results: [
        { title: "Task 0", outcome: "overtime" },
        { title: "Task 1", outcome: "failed" },
        { title: "Task 2", outcome: "unfinished" },
      ],
    });
  });

  it("PLAN-11: every model fails and the user still gets a full day", async () => {
    writePlan.mockRejectedValue(new AiUnavailableError([]));
    expect(await planDay(deps, CONTRACT)).toBe("planned");
    expect(plans[0]?.tasks).toHaveLength(2);
    for (const t of plans[0]?.tasks ?? [])
      expect(t).toMatchObject({ model: null, promptVersion: null, quiz: null, windowId: "w1" });
  });

  it("PLAN-11: close to the first window it does not ask the AI", async () => {
    now = "2026-12-07T12:50:00.000Z";
    await planDay(deps, CONTRACT);
    expect(writePlan).not.toHaveBeenCalled();
    expect(claims).toEqual([]);
    expect(plans[0]?.tasks).toHaveLength(2);
  });

  it("asks no AI if another run has the day, or before its time", async () => {
    accept = false;
    expect(await planDay(deps, CONTRACT)).toBe("none");
    now = "2026-12-06T17:09:00.000Z";
    expect(await planDay(deps, CONTRACT)).toBe("none");
    raw.planning = null;
    expect(await planDay(deps, CONTRACT)).toBe("none");
    expect(writePlan).not.toHaveBeenCalled();
    expect(plans).toEqual([]);
  });

  it("PLAN-06: a day off is planned with no task and no AI", async () => {
    raw.planning = planning({ day: day({ ...unplanned, windows: [], quota: 0 }) });
    await planDay(deps, CONTRACT);
    expect(plans[0]).toMatchObject({ quota: 0, tasks: [] });
    expect(writePlan).not.toHaveBeenCalled();
  });

  it("an empty pool falls back to the fixed list", async () => {
    pools = {};
    writePlan.mockRejectedValue(new AiUnavailableError([]));
    await planDay(deps, CONTRACT);
    expect(plans[0]?.tasks).toHaveLength(2);
  });

  it("PLAN-08: a review keeps its problem even if the pool no longer has it", async () => {
    raw.planning = planning({
      history: [
        {
          taskType: "lc_solve",
          candidateId: "word-ladder",
          title: "Giải bài Word Ladder",
          date: "2026-12-03",
          status: "passed",
          overtime: false,
          isDebt: false,
          passedAt: "2026-12-03T13:30:00+00:00",
        },
      ],
    });
    writePlan.mockRejectedValue(new AiUnavailableError([]));
    await planDay(deps, CONTRACT);
    const review = plans[0]?.tasks.find((t) => t.taskType === "lc_review");
    expect(review).toMatchObject({ candidateId: "word-ladder" });
    expect(review?.title).toContain("Word Ladder");
  });

  it("ONB-15: chapters come from the user's material; its blocked sites stay closed", async () => {
    raw.planning = planning({
      playbook: { slug: "student-exam", version: 1 },
      roadmap: [{ title: "Tuần 1", items: [], chapterIds: ["m1:2"] }],
      materials: [
        {
          id: "m1",
          title: "Giáo trình",
          domains: ["ocw.mit.edu", "m.youtube.com"],
          outline: {
            chapters: [
              { id: "m1:1", title: "Giới hạn", topics: ["lim"], pages: [1, 9] },
              { id: "m1:2", title: "Đạo hàm", topics: [], pages: null },
            ],
          },
        },
      ],
    });
    await planDay(deps, CONTRACT);
    expect(plans[0]?.tasks[0]?.candidateId).toBe("m1:2");
    // Steps on the user's own material are the model's.
    expect(plans[0]?.tasks[0]?.instructions).toEqual(["Đọc trang 3"]);
    expect(plans[0]?.tasks[0]?.title).toContain("Đạo hàm");
    expect(plans[0]?.tasks[0]?.allowedDomains).toContain("ocw.mit.edu");
    expect(plans[0]?.tasks[0]?.allowedDomains).not.toContain("m.youtube.com");
    // Nothing was studied yet, so there is no recall quiz.
    expect(plans[0]?.tasks.map((t) => t.taskType)).not.toContain("exam_recall");
  });

  it("without a readable chapter the roadmap week is the work", async () => {
    raw.planning = planning({
      playbook: { slug: "student-exam", version: 1 },
      materials: [{ id: "m1", title: "Sách", domains: [], outline: null }],
    });
    writePlan.mockRejectedValue(new AiUnavailableError([]));
    await planDay(deps, CONTRACT);
    expect(plans[0]?.tasks).toHaveLength(2);
    expect(plans[0]?.tasks[0]?.title).toContain("Đồ thị");
  });

  it("every task type of every playbook has a text without AI", () => {
    const types = PLAYBOOKS.flatMap((p) => p.taskTypes.map((t) => t.id));
    expect(types.filter((id) => !TEMPLATE_TASK_TYPES.includes(id))).toEqual([]);
  });
});

describe("one cron run", () => {
  it("keeps going when one contract fails", async () => {
    const load = vi.fn(async (id: string) => {
      if (id === "bad") throw new Error("broken row");
      return parseSettlement(structuredClone(settlement()));
    });
    now = "2026-12-07T17:01:00.000Z";
    const log = vi.fn();
    await runTick({
      ...deps,
      log,
      store: {
        ...deps.store,
        loadSettlement: load,
        dueDays: async () => [
          { contractId: "bad", kind: "settle" },
          { contractId: CONTRACT, kind: "settle" },
        ],
      },
    });
    expect(saved).toHaveLength(1);
    expect(log).toHaveBeenCalledWith("job failed", expect.objectContaining({ contractId: "bad" }));
  });

  it("reads each shared pool once per run", async () => {
    const readPool = vi.fn(async () => POOL);
    now = "2026-12-07T12:55:00.000Z";
    await runTick({
      ...deps,
      store: {
        ...deps.store,
        readPool,
        dueDays: async () => [
          { contractId: "x", kind: "guard" },
          { contractId: "y", kind: "guard" },
        ],
      },
    });
    expect(plans).toHaveLength(2);
    expect(readPool).toHaveBeenCalledTimes(1);
  });

  it("stays within the 50 subrequests of a free Worker", () => {
    const aiCalls = AI_CHAINS.batch.reduce((n, m) => n + 1 + m.retries503 + m.retriesOutput, 0);
    const { SETTLE, GUARD, PLAN } = PLANNER.BATCH;
    const sharedPools = 3;
    // due + pools + (load, save) per settlement and template plan + (load, claim, AI, save) per plan
    const total = 1 + sharedPools + 2 * SETTLE + 2 * GUARD + PLAN * (3 + aiCalls);
    expect(total).toBeLessThanOrEqual(50);
  });
});

describe("refreshing the shared pools", () => {
  it("merges the tags' lists and survives a source that is down", async () => {
    const store: Partial<Record<PoolSource, string[]>> = {};
    const log = vi.fn();
    const refresh: RefreshDeps = {
      savePool: async (source, rows) => {
        store[source] = rows.map((r) => r.id);
      },
      problemsByTag: async (tag) => {
        if (tag === "string") throw new Error("down");
        return tag === "array" ? POOL.slice(0, 2) : POOL.slice(1, 3);
      },
      models: async () => {
        throw new Error("down");
      },
      repos: async () => [],
      now: () => now,
      log,
    };
    await refreshPools(refresh);
    expect(store).toEqual({ leetcode_pool: ["problem-a", "problem-b", "problem-c"] });
    expect(log).toHaveBeenCalledWith(
      "pool source failed",
      expect.objectContaining({ part: "string" }),
    );
    expect(log).toHaveBeenCalledWith(
      "pool source failed",
      expect.objectContaining({ part: "hf_models" }),
    );
  });
});
