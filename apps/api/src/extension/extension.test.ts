import { EXTENSION } from "@repo/config";
import type { Lockdown, Unlock } from "@repo/core";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { step3 } from "../test-stubs";
import { memoryWorkStore } from "../work/memory-store";
import type { DeviceStore } from "./device-store";
import type { LoadedLocks, LockStore, UnlockPatch } from "./lock-store";
import { hashToken } from "./token";

const USER = "00000000-0000-4000-8000-00000000000a";
const OTHER = "00000000-0000-4000-8000-00000000000b";
const T1 = "11111111-1111-4111-8111-111111111111";
const TZ = "Asia/Ho_Chi_Minh";
const SENTENCE = "I sign this contract myself.";
const day = (over: object = {}) => ({
  date: "2026-12-07",
  tz: TZ,
  startsAt: "2026-12-06T17:00:00+00:00",
  endsAt: "2026-12-07T17:00:00+00:00",
  windows: [
    {
      id: "w1",
      start: "20:00",
      end: "22:00",
      startsAt: "2026-12-07T13:00:00+00:00",
      endsAt: "2026-12-07T15:00:00+00:00",
      tasks: 2,
    },
  ],
  quota: 2,
  quotaRef: 2,
  planAfter: null,
  plannedAt: "2026-12-06T17:11:00+00:00" as string | null,
  settledAt: null,
  quotaMet: null,
  streakAfter: null,
  ...over,
});
const contract = (over: object = {}) => ({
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
  blocklist: { presets: [], custom: ["youtube.com", "reddit.com"], whitelist: [] },
  schedule: [{ id: "w1", weekday: 1, start: "20:00", end: "22:00" }],
  changes: [] as object[],
  timezoneChanges: [],
  restDays: [],
  days: [day()],
  ...over,
});
const task = (over: object = {}) => ({
  id: T1,
  date: "2026-12-07",
  status: "scheduled",
  isDebt: false,
  debtSince: null,
  originTaskId: null,
  cancelReason: null,
  attempts: 0,
  createdAt: "2026-12-06T17:11:00+00:00",
  passedAt: null,
  allowedDomains: ["leetcode.com"],
  timeboxMin: 30,
  quizVersion: 0,
  submissions: [],
  taskType: "lc_solve",
  candidateId: "two-sum",
  title: "Two Sum",
  instructions: ["secret steps"],
  acceptance: ["a"],
  verify: [{ type: "ai_text", rubricId: "solution_explanation", minWords: 3, maxPasteChars: 40 }],
  startedAt: null,
  sessionCode: "K7PQ",
  ...over,
});

let now: string;
let app: ReturnType<typeof createApp>;
let devices: { id: string; userId: string; hash: string; incognito: boolean }[];
let reports: unknown[];
let locks: Record<string, LoadedLocks>;
let saves: UnlockPatch[];
/** Runs before a save, to let another writer in between. */
let beforeSave: (() => void) | null;

const deviceStore: DeviceStore = {
  async connect(userId, deviceId, hash) {
    const known = devices.find((d) => d.id === deviceId && d.userId === userId);
    if (known) known.hash = hash;
    else devices.push({ id: `d${devices.length + 1}`, userId, hash, incognito: false });
    return known?.id ?? `d${devices.length}`;
  },
  async seen(hash, incognito) {
    const device = devices.find((d) => d.hash === hash);
    if (device === undefined) return null;
    device.incognito = incognito;
    return { id: device.id, userId: device.userId };
  },
  async recordBudget(...args) {
    reports.push(args);
  },
};
const lockStore: LockStore = {
  loadLocks: async (userId) => structuredClone(locks[userId] ?? null),
  async saveUnlock(_contractId, revision, patch) {
    beforeSave?.();
    beforeSave = null;
    const row = locks[USER];
    if (row === undefined || row.revision !== revision) return false;
    saves.push(patch);
    row.revision += 1;
    row.streak = patch.streak;
    const { unlock } = patch;
    if (unlock.id === undefined) row.unlocks.push({ ...unlock, id: T1 });
    else row.unlocks = row.unlocks.map((u) => (u.id === unlock.id ? unlock : u));
    return true;
  },
};
function setup(json = contract(), tasks = [task()]) {
  const memory = memoryWorkStore({ contract: json, tasks }, () => now);
  app = createApp({
    ...step3,
    devices: deviceStore,
    locks: lockStore,
    tasks: { ...step3.tasks, work: memory.store, now: () => now },
    allowedOrigin: "http://localhost:5173",
    verifyToken: async (t) => (t === "good" ? USER : t === "other" ? OTHER : null),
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
  return memory;
}
// biome-ignore lint/suspicious/noExplicitAny: test helper for JSON bodies
type Json = any;
async function call(method: string, path: string, body?: unknown, token = "good") {
  const res = await app.request(path, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, json: (await res.json()) as Json };
}
const connect = async (deviceId: string | null = null, token = "good") =>
  (await call("POST", "/me/devices", { deviceId }, token)).json as {
    deviceId: string;
    token: string;
  };
const sync = (token: string, body: object = {}) =>
  call("POST", "/ext/sync", { incognitoAllowed: true, usage: [], ...body }, token);

beforeEach(() => {
  now = "2026-12-07T13:10:00.000Z";
  devices = [];
  reports = [];
  saves = [];
  beforeSave = null;
  locks = {
    [USER]: {
      contractId: "c1",
      revision: 0,
      status: "active",
      sentence: SENTENCE,
      streak: { current: 4, best: 6 },
      lockdowns: [],
      unlocks: [],
      usage: [{ date: "2026-12-07", usedMin: 17, deviceMin: 3 }],
    },
  };
  setup();
});

describe("POST /me/devices", () => {
  it("EXT-01: a random token, returned once and stored only as a hash", async () => {
    const { deviceId, token } = await connect();
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(devices).toEqual([
      { id: deviceId, userId: USER, hash: await hashToken(token), incognito: false },
    ]);
    expect(JSON.stringify(devices)).not.toContain(token);
    expect((await connect()).token).not.toBe(token);
  });

  it("EXT-01: connecting again ends the old token", async () => {
    const id = "33333333-3333-4333-8333-333333333333";
    devices.push({ id, userId: USER, hash: "x", incognito: true });
    const first = await connect(id);
    const second = await connect(id);
    expect([first.deviceId, second.deviceId]).toEqual([id, id]);
    expect((await sync(first.token)).status).toBe(401);
    expect((await sync(second.token)).status).toBe(200);
  });

  it("refuses strangers and wrong bodies", async () => {
    expect((await call("POST", "/me/devices", { deviceId: null }, "bad")).status).toBe(401);
    for (const body of [{}, { deviceId: "x" }, { deviceId: null, userId: OTHER }])
      expect((await call("POST", "/me/devices", body)).status).toBe(400);
  });
});

describe("POST /ext/sync", () => {
  it("EXT-02: a device token opens /ext only, and a user token never does", async () => {
    const { token } = await connect();
    for (const path of ["/me", "/me/state", `/tasks/${T1}`, "/unlock/emergency"])
      expect((await call("GET", path, undefined, token)).status).toBe(401);
    expect((await call("POST", "/me/devices", { deviceId: null }, token)).status).toBe(401);
    expect((await sync("good")).status).toBe(401);
    expect((await sync("A".repeat(43))).status).toBe(401);
  });

  it("EXT-04: gives what core needs to compute offline, and nothing about the work", async () => {
    const memory = setup();
    memory.db.sessions.push(
      {
        id: "s0",
        taskId: T1,
        startedAt: "2026-12-07T12:00:00+00:00",
        endedAt: "2026-12-07T12:20:00+00:00",
        violationCount: 0,
        overtimeAt: null,
      },
      {
        id: "s1",
        taskId: T1,
        startedAt: "2026-12-07T13:05:00+00:00",
        endedAt: null,
        violationCount: 0,
        overtimeAt: null,
      },
    );
    const lockdown: Lockdown = {
      kind: "voluntary",
      startsAt: "2026-12-07T12:00:00.000Z",
      endsAt: "2026-12-07T16:00:00.000Z",
    };
    locks[USER]?.lockdowns.push(lockdown);
    const { json } = await sync((await connect()).token);
    expect(json).toMatchObject({
      now,
      locale: "vi",
      snapshot: {
        contractStatus: "active",
        budgetMin: 60,
        lists: { blockMode: "blacklist", blacklist: ["youtube.com", "reddit.com"], whitelist: [] },
        lockdowns: [lockdown],
        unlocks: [],
        usage: [{ date: "2026-12-07", usedMin: 17, deviceMin: 3 }],
        tasks: [{ id: T1, status: "scheduled", allowedDomains: ["leetcode.com"], timeboxMin: 30 }],
      },
      board: { next: { id: T1, title: "Two Sum", timeboxMin: 30 }, debts: 0, done: 0, quota: 2 },
    });
    expect(json.snapshot.days.map((d: Json) => d.date)).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
    ]);
    expect(json.snapshot.sessions.map((s: Json) => s.startedAt)).toEqual([
      "2026-12-07T13:05:00.000Z",
    ]);
    expect(JSON.stringify(json)).not.toMatch(/K7PQ|secret steps|verify|sentence|goal/);
  });

  it("EXT-05: a late plan leaves its window open", async () => {
    setup(contract({ days: [day({ plannedAt: null })] }), []);
    now = "2026-12-07T13:20:00.000Z";
    const { json } = await sync((await connect()).token);
    expect(json.snapshot.days[0]).toMatchObject({ quota: 0, windows: [] });
    expect(json.board.next).toBeNull();
  });

  it("CHG-11: the lists and the budget in force now", async () => {
    const change = {
      id: "x1",
      group: "blocking",
      kind: "tighten",
      requestedAt: "2026-12-07T10:00:00+00:00",
      appliedAt: null,
      cancelledAt: null,
    };
    const domain = (d: string, effectiveAt: string) => ({
      ...change,
      ops: [{ op: "addDomain", list: "blacklist", domain: d }],
      effectiveAt,
    });
    const changes = [
      domain("now.com", "2026-12-07T10:00:00+00:00"),
      domain("later.com", "2026-12-09T10:00:00+00:00"),
    ];
    setup(contract({ changes }));
    const { json } = await sync((await connect()).token);
    expect(json.snapshot.lists.blacklist).toEqual(["youtube.com", "reddit.com", "now.com"]);
  });

  it("EXT-03: no active contract, no snapshot", async () => {
    const { token } = await connect(null, "other");
    expect(await sync(token)).toEqual({
      status: 200,
      json: { now, locale: null, snapshot: null, board: null },
    });
  });

  it("ONB-16: keeps whether incognito windows are allowed", async () => {
    const { token } = await connect();
    await sync(token);
    expect(devices[0]?.incognito).toBe(true);
    await sync(token, { incognitoAllowed: false });
    expect(devices[0]?.incognito).toBe(false);
  });

  it("EXT-07: takes minutes of known days only", async () => {
    const { deviceId, token } = await connect();
    const usage = [
      { date: "2026-12-07", minutes: 5 },
      { date: "2026-11-07", minutes: 5 },
      { date: "2026-12-08", minutes: 5 },
    ];
    await sync(token, { usage });
    expect(reports).toEqual([[deviceId, "2026-12-07", 5]]);
    for (const bad of [{ minutes: -1 }, { minutes: 1.5 }, { minutes: 1501 }, { date: "today" }]) {
      const one = { date: "2026-12-07", minutes: 5, ...bad };
      expect((await sync(token, { usage: [one] })).status).toBe(400);
    }
    const many = Array(EXTENSION.OFFLINE_HOURS).fill(usage[0]);
    expect((await sync(token, { usage: many })).status).toBe(400);
  });
});

describe("/unlock/emergency", () => {
  const view = async () => (await call("GET", "/unlock/emergency")).json;
  const confirm = (sentence: string, id = T1) =>
    call("POST", "/unlock/emergency/confirm", { id, sentence });

  it("EMG-01, EMG-11: request, wait, type the sentence of the contract", async () => {
    expect(await view()).toEqual({
      unlock: { now, sentence: SENTENCE, blocked: null, left: 2, pending: null, openUntil: null },
    });
    const { json } = await call("POST", "/unlock/emergency");
    const pending = {
      id: T1,
      eligibleAt: "2026-12-07T13:40:00.000Z",
      confirmBy: "2026-12-07T13:50:00.000Z",
    };
    expect(json.unlock).toMatchObject({ blocked: "REQUEST_PENDING", pending });
    expect(await confirm(SENTENCE)).toMatchObject({
      status: 409,
      json: { error: "NOT_YET_ELIGIBLE" },
    });
    now = "2026-12-07T13:45:00.000Z";
    expect((await confirm("i sign")).json).toEqual({ error: "SENTENCE_MISMATCH" });
    expect((await confirm(`  ${SENTENCE} `)).json.unlock).toMatchObject({
      left: 1,
      pending: null,
      openUntil: "2026-12-07T14:00:00.000Z",
    });
    expect(saves).toMatchObject([
      { streak: { current: 4, best: 6 }, discipline: [] },
      {
        unlock: { id: T1, status: "granted", grantedAt: now },
        streak: { current: 0, best: 6 },
        discipline: [{ kind: "emergency_unlock", at: now }],
      },
    ]);
  });

  it("EMG-05, EMG-08: decided again if another request came first", async () => {
    beforeSave = () => {
      const row = locks[USER];
      if (row === undefined) return;
      row.revision += 1;
      const other: Unlock = {
        id: T1,
        status: "pending",
        requestedAt: now,
        eligibleAt: "2026-12-07T13:40:00.000Z",
        grantedAt: null,
        expiresAt: null,
      };
      row.unlocks.push(other);
    };
    expect(await call("POST", "/unlock/emergency")).toEqual({
      status: 409,
      json: { error: "REQUEST_PENDING" },
    });
    expect(saves).toEqual([]);
  });

  it("EMG-09: not during a lockdown", async () => {
    locks[USER]?.lockdowns.push({
      kind: "bankrupt",
      startsAt: day().startsAt,
      endsAt: day().endsAt,
    });
    expect((await view()).unlock.blocked).toBe("LOCKDOWN_ACTIVE");
    expect((await call("POST", "/unlock/emergency")).json).toEqual({ error: "LOCKDOWN_ACTIVE" });
  });

  it("nothing without a contract, a sign-in or a proper body", async () => {
    expect((await call("GET", "/unlock/emergency", undefined, "other")).json).toEqual({
      unlock: null,
    });
    expect((await call("POST", "/unlock/emergency", undefined, "other")).json).toEqual({
      error: "NO_CONTRACT",
    });
    expect((await call("GET", "/unlock/emergency", undefined, "bad")).status).toBe(401);
    expect((await confirm(SENTENCE, "x")).status).toBe(400);
    expect((await confirm("x".repeat(501))).status).toBe(400);
  });
});
