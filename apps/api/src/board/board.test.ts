import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { step3 } from "../test-stubs";
import { memoryWorkStore } from "../work/memory-store";
import type { BoardStore, RecordRows } from "./board-store";

const USER = "00000000-0000-4000-8000-00000000000a";
const T1 = "11111111-1111-4111-8111-111111111111";
const T2 = "22222222-2222-4222-8222-222222222222";
const T3 = "33333333-3333-4333-8333-333333333333";
const TZ = "Asia/Ho_Chi_Minh";
const window = (id: string, start: string, startsAt: string, endsAt: string) => ({
  id,
  start,
  end: "23:00",
  startsAt,
  endsAt,
  tasks: 1,
});
/** Monday 2026-12-07 in Vietnam. */
const DAY = {
  date: "2026-12-07",
  tz: TZ,
  startsAt: "2026-12-06T17:00:00+00:00",
  endsAt: "2026-12-07T17:00:00+00:00",
  windows: [
    window("w1", "20:00", "2026-12-07T13:00:00+00:00", "2026-12-07T14:00:00+00:00"),
    window("w2", "22:00", "2026-12-07T15:00:00+00:00", "2026-12-07T16:00:00+00:00"),
  ],
  quota: 2,
  quotaRef: 2,
  planAfter: null,
  plannedAt: "2026-12-06T17:11:00+00:00" as string | null,
  settledAt: null as string | null,
  quotaMet: null as boolean | null,
  streakAfter: null as number | null,
};
const contract = {
  contractId: "c1",
  userId: USER,
  signedAt: "2026-12-01T03:00:00+00:00",
  playbook: { slug: "dev-leetcode", version: 1 },
  goal: { statement: "s", metric: "m", target: "t" },
  level: "intermediate",
  deadline: "2027-03-31",
  tasksPerHour: 1,
  budgetMin: 60,
  blockMode: "blacklist",
  timezone: TZ,
  locale: "vi",
  blocklist: null,
  schedule: [],
  changes: [],
  timezoneChanges: [],
  restDays: [],
};
const row = (id: string, over: object = {}) => ({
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
  timeboxMin: 30,
  quizVersion: 0,
  submissions: [],
  taskType: "lc_solve",
  candidateId: "two-sum",
  title: `Task ${id[0]}`,
  instructions: ["i"],
  acceptance: ["a"],
  verify: [{ type: "ai_text", rubricId: "solution_explanation", minWords: 3, maxPasteChars: 40 }],
  startedAt: null,
  sessionCode: null,
  ...over,
});
const failed = (verdictAt: string) => ({
  attemptNo: 1,
  submittedAt: "2026-12-07T13:00:00+00:00",
  verdict: "fail",
  verdictAt,
  verifier: "ai_text",
});

const REPORT = {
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
  forecast: null,
};
const rows: RecordRows = {
  streak: { current: 3, best: 8 },
  ledger: [{ delta: 1, reason: "unfinished", at: "2026-12-06T17:01:00Z", title: "3Sum" }],
  discipline: [{ kind: "bankruptcy", at: "2026-11-20T17:00:00Z" }],
};
let asked: unknown[][];
let memory: ReturnType<typeof memoryWorkStore>;
let app: ReturnType<typeof createApp>;
let now: string;

function setup(tasks: ReturnType<typeof row>[], days: (typeof DAY)[] = [DAY]) {
  memory = memoryWorkStore({ contract: { ...contract, days }, tasks }, () => now);
  const board: BoardStore = {
    taskTexts: async (...args) => {
      asked.push(["taskTexts", ...args]);
      return [
        { id: T1, why: "Hai con trỏ còn sống.", windowId: "w2" },
        { id: T2, why: null, windowId: "w1" },
      ];
    },
    streak: async (...args) => {
      asked.push(["streak", ...args]);
      return rows.streak;
    },
    record: async (...args) => {
      asked.push(["record", ...args]);
      return rows;
    },
    reports: async (...args) => {
      asked.push(["reports", ...args]);
      return [REPORT];
    },
  };
  app = createApp({
    ...step3,
    board,
    tasks: { ...step3.tasks, work: memory.store, now: () => now },
    allowedOrigin: "http://localhost:5173",
    verifyToken: async (t) => (t === "good" ? USER : t === "other" ? "someone-else" : null),
    store: {
      getProfile: async () => ({
        displayName: null,
        timezone: TZ,
        ageConfirmed: true,
        locale: "vi" as const,
      }),
      saveProfile: async () => {},
      hasActiveContract: async () => true,
    },
    onboarding: {
      getDraft: async () => null,
      startDraft: async () => {
        throw new Error("unused");
      },
      saveGoal: async () => false,
    },
    normalizeGoal: async () => {
      throw new Error("unused");
    },
    now: () => now,
  });
}
// biome-ignore lint/suspicious/noExplicitAny: test helper for JSON bodies
type Json = any;
async function call(path: string, token = "good", method = "GET") {
  const res = await app.request(path, { method, headers: { Authorization: `Bearer ${token}` } });
  return { status: res.status, json: (await res.json()) as Json };
}

beforeEach(() => {
  now = "2026-12-07T13:10:00.000Z";
  asked = [];
  setup([row(T1), row(T2)]);
});

describe("GET /me/state", () => {
  it("BOARD-01: today's tasks by window, with what the page shows", async () => {
    const { json } = await call("/me/state");
    expect(json.board).toMatchObject({
      now,
      date: "2026-12-07",
      tz: TZ,
      quota: 2,
      done: 0,
      debts: 0,
      threshold: 6,
      phase: "open",
      inSession: null,
      next: T2,
      streak: { current: 3, best: 8 },
    });
    expect(json.board.windows).toEqual([
      {
        start: "20:00",
        end: "23:00",
        startsAt: "2026-12-07T13:00:00.000Z",
        endsAt: "2026-12-07T14:00:00.000Z",
      },
      {
        start: "22:00",
        end: "23:00",
        startsAt: "2026-12-07T15:00:00.000Z",
        endsAt: "2026-12-07T16:00:00.000Z",
      },
    ]);
    expect(json.board.tasks.map((t: Json) => [t.id, t.why, t.blocked])).toEqual([
      [T2, null, null],
      [T1, "Hai con trỏ còn sống.", null],
    ]);
    expect(asked).toContainEqual(["taskTexts", USER, [T1, T2]]);
    expect(asked).toContainEqual(["streak", USER, "c1"]);
  });

  it("BOARD-03: debts come first and block the rest", async () => {
    setup([row(T1), row(T3, { date: "2026-12-06", isDebt: true, debtSince: "2026-12-06" })]);
    const { board } = (await call("/me/state")).json;
    expect(board).toMatchObject({ next: T3, debts: 1 });
    expect(board.tasks).toMatchObject([
      { id: T3, isDebt: true, debtSince: "2026-12-06", blocked: null },
      { id: T1, blocked: "DEBT_FIRST" },
    ]);
  });

  it("BOARD-06: a day without a plan says whether one is still coming", async () => {
    setup([], [{ ...DAY, plannedAt: null }]);
    expect((await call("/me/state")).json.board).toMatchObject({ phase: "planning", tasks: [] });
    now = "2026-12-07T15:15:01.000Z";
    expect((await call("/me/state")).json.board.phase).toBe("unplanned");
  });

  it("the open day, not a settled one", async () => {
    const settled = {
      ...DAY,
      date: "2026-12-06",
      settledAt: "2026-12-06T17:10:00+00:00",
      quotaMet: true,
      streakAfter: 3,
    };
    setup([], [settled, DAY]);
    expect((await call("/me/state")).json.board.date).toBe("2026-12-07");
  });

  it("says nothing of how a task is checked", async () => {
    const { json } = await call("/me/state");
    expect(JSON.stringify(json)).not.toMatch(/verify|rubric|sessionCode/);
  });

  it("no contract: no board; no token: nothing", async () => {
    expect(await call("/me/state", "other")).toEqual({ status: 200, json: { board: null } });
    expect((await call("/me/state", "bad")).status).toBe(401);
    expect((await call("/me/record", "bad")).status).toBe(401);
  });
});

describe("GET /me/reports", () => {
  it("REP-08: the reports of who asks, also without a contract", async () => {
    setup([]);
    expect((await call("/me/reports", "other")).json).toEqual({ reports: [REPORT] });
    expect(asked).toEqual([["reports", "someone-else"]]);
    expect((await call("/me/reports", "bad")).status).toBe(401);
  });
});

describe("GET /me/record", () => {
  it("BOARD-05: streak, open debts, threshold, the log and the record", async () => {
    setup([row(T1), row(T3, { date: "2026-12-06", isDebt: true, debtSince: "2026-12-06" })]);
    expect((await call("/me/record")).json.record).toEqual({
      tz: TZ,
      threshold: 6,
      debts: [{ id: T3, title: "Task 3", debtSince: "2026-12-06" }],
      ...rows,
    });
    expect(asked).toEqual([["record", USER, "c1"]]);
  });

  it("BOARD-05, OUT-06: the record outlives the contract, in the time zone of the profile", async () => {
    const { json } = await call("/me/record", "other");
    expect(json.record).toMatchObject({
      tz: TZ,
      threshold: null,
      debts: [],
      discipline: rows.discipline,
    });
    expect(asked).toEqual([["record", "someone-else", null]]);
  });

  it("BOARD-05: there is no way to delete it", async () => {
    const res = await app.request("/me/record", {
      method: "DELETE",
      headers: { Authorization: "Bearer good" },
    });
    expect(res.status).toBe(404);
  });
});

describe("GET /tasks/:id", () => {
  it("gives the reason of the task and a link built from its id", async () => {
    expect((await call(`/tasks/${T1}`)).json.task).toMatchObject({
      why: "Hai con trỏ còn sống.",
      link: "https://leetcode.com/problems/two-sum/",
      blocked: null,
      canAppeal: false,
      replacedBy: null,
    });
  });

  it("BOARD-07: says that the last session closed with nothing handed in", async () => {
    setup([row(T1, { status: "active" })]);
    const sessionAt = (startedAt: string) => {
      memory.db.sessions.push({
        id: startedAt,
        taskId: T1,
        startedAt,
        endedAt: null,
        violationCount: 0,
        overtimeAt: null,
      });
    };
    sessionAt("2026-12-07T13:05:00+00:00");
    expect((await call(`/tasks/${T1}`)).json.task).toMatchObject({ lapsed: false, limitMin: 60 });
    now = "2026-12-07T14:05:00.000Z";
    expect((await call(`/tasks/${T1}`)).json.task).toMatchObject({ lapsed: true, session: null });
  });

  it("BOARD-08: the visits counted in this session, and that the last one was voided", async () => {
    setup([row(T1, { status: "active" })]);
    const session = {
      id: "s",
      taskId: T1,
      startedAt: "2026-12-07T13:05:00+00:00",
      endedAt: null as string | null,
      violationCount: 2,
      overtimeAt: null,
    };
    memory.db.sessions.push(session);
    expect((await call(`/tasks/${T1}`)).json.task).toMatchObject({
      voided: false,
      session: { violations: 2 },
    });
    setup([row(T1)]);
    memory.db.sessions.push({
      ...session,
      violationCount: 3,
      endedAt: "2026-12-07T13:08:00+00:00",
    });
    expect((await call(`/tasks/${T1}`)).json.task).toMatchObject({ voided: true, session: null });
  });

  it("no link for an id that is not one", async () => {
    setup([row(T1, { candidateId: "../../evil" }), row(T2, { taskType: "gone" })]);
    expect((await call(`/tasks/${T1}`)).json.task.link).toBeNull();
    expect((await call(`/tasks/${T2}`)).json.task.link).toBeNull();
  });

  it("BOARD-03: says what starting it would be refused with", async () => {
    setup([row(T1), row(T3, { date: "2026-12-06", isDebt: true, debtSince: "2026-12-06" })]);
    expect((await call(`/tasks/${T1}`)).json.task.blocked).toBe("DEBT_FIRST");
  });

  it("an order that an appeal cancelled replaces nothing", async () => {
    setup([
      row(T1, { status: "passed", attempts: 2 }),
      row(T2, { originTaskId: T1, status: "cancelled", cancelReason: "appeal" }),
    ]);
    expect((await call(`/tasks/${T1}`)).json.task.replacedBy).toBeNull();
  });

  it("BOARD-04: a failed task can be appealed until another session starts", async () => {
    const submissions = [failed("2026-12-07T13:05:00+00:00")];
    const tasks = () => [
      row(T1, { status: "failed", attempts: 1, submissions }),
      row(T2, { originTaskId: T1 }),
    ];
    setup(tasks());
    expect((await call(`/tasks/${T1}`)).json.task).toMatchObject({
      canAppeal: true,
      replacedBy: T2,
    });
    setup(tasks());
    memory.db.sessions.push({
      id: "s1",
      taskId: T2,
      startedAt: "2026-12-07T13:06:00+00:00",
      endedAt: null,
      violationCount: 0,
      overtimeAt: null,
    });
    expect((await call(`/tasks/${T1}`)).json.task.canAppeal).toBe(false);
  });
});
