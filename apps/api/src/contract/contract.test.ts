import { TERMS } from "@repo/config";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { step3 } from "../test-stubs";
import { memoryWorkStore } from "../work/memory-store";
import { parseTerms, type TermsPatch, type TermsStore } from "./terms-store";

const USER = "00000000-0000-4000-8000-00000000000a";
const T1 = "11111111-1111-4111-8111-111111111111";
const T2 = "22222222-2222-4222-8222-222222222222";
const W1 = "33333333-3333-4333-8333-333333333331";
const W2 = "33333333-3333-4333-8333-333333333332";
const TZ = "Asia/Ho_Chi_Minh";
// Monday 7 December 2026, 20:10 in Ho Chi Minh City.
const NOW = "2026-12-07T13:10:00.000Z";
const IN_72H = "2026-12-10T13:10:00.000Z";
/** A schedule changes with a day, never in the middle of one (CHG-08). */
const NEXT_DAY = "2026-12-10T17:00:00.000Z";

const day = (over: object = {}) => ({
  date: "2026-12-07",
  tz: TZ,
  startsAt: "2026-12-06T17:00:00+00:00",
  endsAt: "2026-12-07T17:00:00+00:00",
  windows: [
    {
      id: W1,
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
  plannedAt: "2026-12-06T17:11:00+00:00",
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
  schedule: [
    { id: W1, weekday: 1, start: "20:00", end: "22:00" },
    { id: W2, weekday: 3, start: "20:00", end: "22:00" },
  ],
  changes: [] as object[],
  timezoneChanges: [] as object[],
  restDays: [] as object[],
  days: [day()],
  protectedBlocks: [{ weekday: 1, start: "12:00", end: "13:00", label: "Lunch" }],
  estimate: { minHours: 20, maxHours: 40 },
  worked: [],
  lockdowns: [] as object[],
  studyDomains: ["leetcode.com"],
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
  instructions: ["x"],
  acceptance: ["a"],
  verify: [{ type: "ai_text", rubricId: "solution_explanation", minWords: 3, maxPasteChars: 40 }],
  startedAt: null,
  sessionCode: null,
  ...over,
});

let now: string;
let json: ReturnType<typeof contract> | null;
let revision: number;
let saves: TermsPatch[];
let events: unknown[];
/** Runs before each save, to let another writer in between. */
let beforeSave: () => void;
let ids: number;
let app: ReturnType<typeof createApp>;

const newId = () => `90000000-0000-4000-8000-${String(++ids).padStart(12, "0")}`;
/** Behaves like load_terms and save_terms. */
const terms: TermsStore = {
  loadTerms: async () => (json === null ? null : parseTerms({ ...json, revision })),
  async saveTerms(_contractId, expected, patch) {
    beforeSave();
    if (json === null || expected !== revision) return false;
    // What does not survive JSON would be lost in the database as well.
    const p: TermsPatch = JSON.parse(JSON.stringify(patch));
    saves.push(p);
    revision += 1;
    const { cancelChange: gone, timezone } = p;
    json = {
      ...json,
      changes: [
        ...json.changes.map((c) =>
          (c as { id: string }).id === gone?.id ? { ...c, cancelledAt: gone.at } : c,
        ),
        ...(p.changes ?? []).map((c) => ({ ...c, id: newId() })),
      ],
      protectedBlocks: (p.protectedBlocks as never) ?? json.protectedBlocks,
      restDays: [
        ...json.restDays.filter((r) => (r as { id: string }).id !== p.cancelRestDay),
        ...(p.restDays ?? []).map((r) => ({ ...r, id: newId(), status: "approved" })),
      ],
      lockdowns: [...json.lockdowns, ...(p.lockdowns ?? [])],
      timezoneChanges: [
        ...json.timezoneChanges,
        ...(timezone === undefined ? [] : [{ ...timezone, id: newId() }]),
      ],
      days: p.sick === undefined ? json.days : [day(p.sick.day)],
    };
    return true;
  },
};

function setup(over: object = {}, tasks = [task()]) {
  json = contract(over);
  const memory = memoryWorkStore({ contract: json, tasks }, () => now);
  app = createApp({
    ...step3,
    terms,
    tasks: {
      ...step3.tasks,
      work: memory.store,
      now: () => now,
      emit: (_contractId, list) => events.push(...list),
    },
    allowedOrigin: "https://uncooked.example.com",
    verifyToken: async (t) => (t === "good" ? USER : null),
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
async function call(method: string, path = "", body?: unknown, token = "good") {
  const res = await app.request(`/contract${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, json: (await res.json()) as Json };
}
const view = async () => (await call("GET")).json.contract;
const form = async (over: object = {}) => {
  const { version, edited } = await view();
  return { version, terms: { ...edited, ...over } };
};
const preview = async (over: object) => call("POST", "/changes/preview", await form(over));
/** What the page does: read, preview, send. */
async function send(body: object) {
  const seen = await call("POST", "/changes/preview", body);
  return seen.status === 200
    ? call("POST", "/changes", { ...body, preview: seen.json.preview })
    : seen;
}
const edit = async (over: object) => send(await form(over));

beforeEach(() => {
  now = NOW;
  revision = 0;
  saves = [];
  events = [];
  ids = 0;
  beforeSave = () => {};
  setup();
});

describe("GET /contract", () => {
  it("TERM-01: the terms in force, the edited ones, what is pending and the check of the plan", async () => {
    await edit({ budgetMin: 90, deadline: "2027-04-30" });
    const v = await view();
    expect(v.tz).toBe(TZ);
    expect(v.goal).toEqual({ statement: "s", metric: "m", target: "t" });
    expect(v.inForce).toMatchObject({ budgetMin: 60, deadline: "2027-03-31" });
    expect(v.edited).toMatchObject({ budgetMin: 90, deadline: "2027-04-30" });
    expect(v.pending).toEqual([
      expect.objectContaining({ group: "blocking", effectiveAt: IN_72H, cancellable: true }),
      expect.objectContaining({ group: "schedule", effectiveAt: NEXT_DAY, cancellable: true }),
    ]);
    expect(v.check).toMatchObject({ minHours: 20, maxHours: 40, verdict: "ok" });
    expect(v.protectedBlocks).toEqual(json?.protectedBlocks);
    expect(v).toMatchObject({ lockdown: null, nextZone: null, sickDay: null, restDays: [] });
  });

  it("TERM-01, CHG-04: a tighter schedule waits for tomorrow and cannot be cancelled", async () => {
    await edit({ tasksPerHour: 2 });
    const [pending] = (await view()).pending;
    expect(pending).toMatchObject({ kind: "tighten", cancellable: false });
    expect((await call("DELETE", `/changes/${pending.id}`)).json.error).toBe("NOT_CANCELLABLE");
  });

  it("TERM-01: the check is of the plan with everything pending in force", async () => {
    const { check, edited } = await view();
    await edit({ schedule: edited.schedule.slice(0, 1) });
    const after = await view();
    expect(after.inForce.schedule).toHaveLength(2);
    expect(after.check.committedHours).toBeLessThan(check.committedHours);
  });

  it("TERM-01: null without an active contract; every write says so", async () => {
    const body = await form();
    json = null;
    expect(await call("GET")).toEqual({ status: 200, json: { contract: null } });
    const none = { status: 409, json: { error: "NO_CONTRACT" } };
    expect(await call("POST", "/changes", { ...body, preview: "" })).toEqual(none);
    expect(await call("POST", "/changes/preview", body)).toEqual(none);
    expect(await call("POST", "/lockdowns", { hours: 24 })).toEqual(none);
  });

  it("TERM-01: rest days from today on, and whether each can still be cancelled", async () => {
    const rest = (id: string, date: string, over: object = {}) => ({
      id,
      date,
      kind: "planned",
      status: "approved",
      requestedAt: "2026-12-01T03:00:00+00:00",
      ...over,
    });
    setup({
      restDays: [
        rest(T1, "2026-12-06"),
        rest(T2, "2026-12-07"),
        rest(W1, "2026-12-20"),
        rest(W2, "2026-12-21", { status: "cancelled" }),
      ],
    });
    expect((await view()).restDays).toEqual([
      { id: T2, date: "2026-12-07", kind: "planned", cancellable: false },
      { id: W1, date: "2026-12-20", kind: "planned", cancellable: true },
    ]);
    // It is a rest day already.
    expect((await view()).sickDay).toBe("ALREADY_REQUESTED");
  });

  it("TERM-09: only a signed-in user", async () => {
    for (const [method, path] of [
      ["GET", ""],
      ["POST", "/changes"],
      ["POST", "/sick-day"],
      ["POST", "/lockdowns"],
    ] as const)
      expect((await call(method, path, method === "GET" ? undefined : {}, "bad")).status).toBe(401);
  });
});

describe("POST /contract/changes", () => {
  it("TERM-03: the preview says what would be stored, and stores nothing", async () => {
    const over = { tasksPerHour: 0.5, blacklist: ["youtube.com", "reddit.com", "leetcode.com"] };
    const seen = await preview(over);
    expect(seen.status).toBe(200);
    expect(saves).toEqual([]);
    expect(seen.json.changes).toEqual([
      expect.objectContaining({ group: "schedule", kind: "relax", effectiveAt: NEXT_DAY }),
      expect.objectContaining({ group: "blocking", kind: "tighten", effectiveAt: NOW }),
    ]);
    expect(seen.json.blockedStudyDomains).toEqual(["leetcode.com"]);
    expect(seen.json.check.minHours).toBe(20);
    expect((await edit(over)).status).toBe(200);
    const stored = saves[0]?.changes?.map(({ group, kind, ops, effectiveAt }) => ({
      group,
      kind,
      ops,
      effectiveAt,
    }));
    expect(stored).toEqual(seen.json.changes);
  });

  it("TERM-03: the check is of the edited plan, not of the one in force", async () => {
    const before = (await view()).check.committedHours;
    const { schedule } = (await view()).edited;
    const fewer = await preview({ schedule: schedule.slice(0, 1) });
    expect(fewer.json.check.committedHours).toBeLessThan(before);
  });

  it("TERM-02: refused if the terms or the protected hours changed since the page was read", async () => {
    const stale = await form({ budgetMin: 30 });
    await edit({ budgetMin: 45 });
    const refused = { status: 409, json: { error: "CONTRACT_CHANGED" } };
    expect(await call("POST", "/changes", { ...stale, preview: "" })).toEqual(refused);
    expect(await call("POST", "/changes/preview", stale)).toEqual(refused);
    const { version } = await view();
    const old = { ...(await form({ budgetMin: 30 })), preview: "" };
    expect((await call("PUT", "/protected", { version, protectedBlocks: [] })).status).toBe(200);
    expect(await call("POST", "/changes", old)).toEqual(refused);
    expect(await call("PUT", "/protected", { version, protectedBlocks: [] })).toEqual(refused);
    expect(saves).toHaveLength(2);
  });

  it("TERM-03: nothing is stored that the preview did not say", async () => {
    // A pending change lands between the two: what was a relax is now a tighten.
    await edit({ budgetMin: 120 });
    const body = await form({ budgetMin: 90, tasksPerHour: 2 });
    now = "2026-12-10T13:09:00.000Z";
    const seen = await call("POST", "/changes/preview", body);
    now = "2026-12-10T13:10:00.000Z";
    const stale = { status: 409, json: { error: "PREVIEW_STALE" } };
    expect(await call("POST", "/changes", { ...body, preview: seen.json.preview })).toEqual(stale);
    expect(await call("POST", "/changes", { ...body, preview: "" })).toEqual(stale);
    expect(await call("POST", "/changes", body)).toMatchObject({ status: 400 });
    const again = await call("POST", "/changes/preview", body);
    // Minutes later on the same day it still says the same; after midnight the schedule moves.
    now = "2026-12-10T13:20:00.000Z";
    const later = await call("POST", "/changes/preview", body);
    expect(later.json.preview).toBe(again.json.preview);
    now = "2026-12-10T17:00:00.000Z";
    const good = { ...body, preview: again.json.preview };
    expect(await call("POST", "/changes", good)).toEqual(stale);
    now = "2026-12-10T13:30:00.000Z";
    expect((await call("POST", "/changes", good)).status).toBe(200);
    expect(saves).toHaveLength(2);
  });

  it("TERM-01: a change that a newer one replaced is no longer listed as pending", async () => {
    await edit({ budgetMin: 200 });
    now = "2026-12-08T13:10:00.000Z";
    await edit({ budgetMin: 120 });
    const { pending } = await view();
    expect(pending).toHaveLength(1);
    expect(pending[0].ops).toEqual([{ op: "set", field: "budgetMin", value: 120 }]);
  });

  it("TERM-02: the version does not depend on the clock", async () => {
    const { version } = await view();
    now = "2026-12-07T14:00:00.000Z";
    expect((await view()).version).toBe(version);
  });

  it("CHG-07: a new window gets its id from the server, a known one keeps its own", async () => {
    const { schedule } = (await view()).edited;
    const added = { id: null, weekday: 5, start: "20:00", end: "21:00" };
    expect((await edit({ schedule: [...schedule, added] })).status).toBe(200);
    const list = (await view()).edited.schedule as { id: string }[];
    expect(list.map((w) => w.id).slice(0, 2)).toEqual([W1, W2]);
    expect(list[2]?.id).toMatch(/^[\da-f-]{36}$/);
  });

  it("TERM-02: a window id that the contract does not have, or twice the same, is refused", async () => {
    const { schedule } = (await view()).edited;
    const foreign = { id: T2, weekday: 5, start: "20:00", end: "21:00" };
    const twice = { id: W1, weekday: 5, start: "20:00", end: "21:00" };
    for (const extra of [foreign, twice])
      expect((await edit({ schedule: [...schedule, extra] })).json.error).toBe("CONTRACT_CHANGED");
    expect(saves).toEqual([]);
  });

  it("TERM-04: core's reasons for a refusal are passed on", async () => {
    expect((await edit({ tasksPerHour: 0.7 })).json.error).toBe("INVALID_TASKS_PER_HOUR");
    expect((await edit({ budgetMin: 999 })).json.error).toBe("INVALID_BUDGET");
    expect((await edit({ schedule: [] })).json.error).toBe("SCHEDULE_EMPTY");
    expect((await edit({})).json.error).toBe("NO_CHANGE");
    expect((await edit({ blacklist: ["com.vn"] })).json.error).toBe("INVALID_DOMAIN");
    expect(saves).toEqual([]);
  });

  it("TERM-04: neither the web app nor the API can be blocked (ENF-15)", async () => {
    for (const host of ["example.com", "uncooked.example.com", "localhost.localdomain"]) {
      const { json: body, status } = await edit({ blacklist: ["youtube.com", "reddit.com", host] });
      if (host.startsWith("localhost")) expect(status).toBe(200);
      else expect(body.error).toBe("APP_DOMAIN");
    }
  });

  it("TERM-04: a malformed body is refused before anything is read", async () => {
    const good = { ...(await form({ budgetMin: 30 })), preview: "" };
    for (const bad of [
      undefined,
      { ...good, extra: 1 },
      { ...good, terms: { ...good.terms, goal: "x" } },
      { ...good, terms: { ...good.terms, blacklist: ["https://a.com/path"] } },
      { ...good, terms: { ...good.terms, blacklist: Array(TERMS.MAX_SITES + 1).fill("a.com") } },
      { ...good, terms: { ...good.terms, budgetMin: "30" } },
    ])
      expect(await call("POST", "/changes", bad)).toEqual({
        status: 400,
        json: { error: "INVALID_BODY" },
      });
  });

  it("TERM-09: decided again on the new version; after three times the user is asked to retry", async () => {
    let others = 1;
    beforeSave = () => {
      if (others-- > 0) revision += 1;
    };
    expect((await edit({ budgetMin: 30 })).status).toBe(200);
    others = 3;
    expect(await edit({ budgetMin: 20 })).toEqual({ status: 503, json: { error: "TRY_AGAIN" } });
    expect(saves).toHaveLength(1);
  });
});

describe("DELETE /contract/changes/:id", () => {
  it("CHG-04: a pending relaxation can be withdrawn", async () => {
    await edit({ budgetMin: 90 });
    const [pending] = (await view()).pending;
    const { status, json: body } = await call("DELETE", `/changes/${pending.id}`);
    expect(status).toBe(200);
    expect(body.contract.pending).toEqual([]);
    expect(body.contract.edited.budgetMin).toBe(60);
    expect(saves[1]).toEqual({ cancelChange: { id: pending.id, at: NOW } });
    expect((await call("DELETE", `/changes/${pending.id}`)).status).toBe(409);
    expect((await call("DELETE", "/changes/x")).status).toBe(400);
  });
});

describe("PUT /contract/protected", () => {
  it("CHG-09: replaces the hours, split at midnight, with their labels", async () => {
    const { version } = await view();
    const protectedBlocks = [{ weekday: 2, start: "23:00", end: "07:00", label: "Sleep" }];
    const { status } = await call("PUT", "/protected", { version, protectedBlocks });
    expect(status).toBe(200);
    expect(saves[0]?.protectedBlocks).toEqual([
      { weekday: 2, start: "23:00", end: "24:00", label: "Sleep" },
      { weekday: 3, start: "00:00", end: "07:00", label: "Sleep" },
    ]);
  });

  it("CHG-09: not over a window of the schedule", async () => {
    const { version } = await view();
    const protectedBlocks = [{ weekday: 1, start: "21:00", end: "23:00", label: null }];
    expect((await call("PUT", "/protected", { version, protectedBlocks })).status).toBe(409);
    expect(saves).toEqual([]);
  });
});

describe("rest and sick days", () => {
  it("REST-01, REST-08: asked for in time, and cancelled before it starts", async () => {
    const { status, json: body } = await call("POST", "/rest-days", { date: "2026-12-20" });
    expect(status).toBe(200);
    expect(saves[0]?.restDays).toEqual([
      { date: "2026-12-20", kind: "planned", status: "approved", requestedAt: NOW },
    ]);
    const [rest] = body.contract.restDays;
    expect((await call("DELETE", `/rest-days/${rest.id}`)).json.contract.restDays).toEqual([]);
    expect(saves[1]).toEqual({ cancelRestDay: rest.id });
  });

  it("REST-08: not once the day has its plan", async () => {
    const rest = { id: T2, date: "2026-12-08", kind: "planned", status: "approved" };
    const restDays = [{ ...rest, requestedAt: "2026-12-01T03:00:00+00:00" }];
    setup({ restDays, days: [day(), day({ date: "2026-12-08", quota: 0, windows: [] })] });
    expect((await view()).restDays[0].cancellable).toBe(false);
    expect((await call("DELETE", `/rest-days/${T2}`)).json.error).toBe("NOT_CANCELLABLE");
  });

  it("REST-02: too late, or not a date", async () => {
    expect((await call("POST", "/rest-days", { date: "2026-12-08" })).json.error).toBe(
      "NOTICE_TOO_SHORT",
    );
    expect((await call("POST", "/rest-days", { date: "2026-02-30" })).status).toBe(400);
  });

  it("TERM-08: a sick day clears today in one write", async () => {
    setup({}, [
      task(),
      task({ id: T2, date: "2026-12-06", isDebt: true, debtSince: "2026-12-06" }),
    ]);
    const { status, json: body } = await call("POST", "/sick-day");
    expect(status).toBe(200);
    const [patch] = saves;
    expect(patch?.restDays).toEqual([
      { date: "2026-12-07", kind: "sick", status: "approved", requestedAt: NOW },
    ]);
    expect(patch?.sick?.day).toEqual({ date: "2026-12-07", quota: 0, windows: [] });
    expect(patch?.sick?.discipline).toEqual([{ kind: "sick_day", at: NOW }]);
    // The debt stays.
    expect(patch?.sick?.work.tasks).toEqual([
      expect.objectContaining({ id: T1, status: "cancelled", cancelReason: "sick" }),
    ]);
    expect(events).toEqual([{ type: "REST_DAY_APPROVED", date: "2026-12-07", kind: "sick" }]);
    expect(body.contract.sickDay).toBe("ALREADY_REQUESTED");
  });

  it("TERM-08, TERM-09: decided again after another write; earlier rest days are not stored twice", async () => {
    const rest = { id: T2, date: "2026-12-20", kind: "planned", status: "approved" };
    const memory = setup({ restDays: [{ ...rest, requestedAt: "2026-12-01T03:00:00+00:00" }] });
    let others = 1;
    beforeSave = () => {
      if (others-- <= 0) return;
      revision += 1;
      memory.db.revision += 1;
    };
    expect((await call("POST", "/sick-day")).status).toBe(200);
    expect(saves).toHaveLength(1);
    expect(saves[0]?.restDays).toHaveLength(1);
    setup();
    revision = 0;
    beforeSave = () => {
      revision += 1;
    };
    expect(await call("POST", "/sick-day")).toEqual({ status: 503, json: { error: "TRY_AGAIN" } });
  });

  it("REST-06: a second sick day in the month is refused, and the page knows it before", async () => {
    const used = { id: T2, date: "2026-12-02", kind: "sick", status: "approved" };
    setup({ restDays: [{ ...used, requestedAt: "2026-12-02T03:00:00+00:00" }] });
    expect((await view()).sickDay).toBe("MONTHLY_LIMIT");
    expect((await call("POST", "/sick-day")).json.error).toBe("MONTHLY_LIMIT");
    expect(saves).toEqual([]);
  });
});

describe("POST /contract/lockdowns", () => {
  it("LOCK-01, LOCK-02, LOCK-04: starts at once, for a length core allows, one at a time", async () => {
    const { status, json: body } = await call("POST", "/lockdowns", { hours: 3 });
    expect(status).toBe(200);
    const endsAt = "2026-12-07T16:10:00.000Z";
    expect(saves[0]?.lockdowns).toEqual([{ kind: "voluntary", startsAt: NOW, endsAt }]);
    expect(body.contract.lockdown).toEqual({ kind: "voluntary", endsAt });
    expect((await call("POST", "/lockdowns", { hours: 1 })).json.error).toBe("ALREADY_LOCKED");
    // Under a lockdown for debt one may still lock oneself in; only the new one is stored.
    const endsAt2 = "2026-12-08T13:10:00.000Z";
    setup({ lockdowns: [{ kind: "bankrupt", startsAt: NOW, endsAt: endsAt2 }] });
    expect((await call("POST", "/lockdowns", { hours: 1 })).status).toBe(200);
    expect(saves[1]?.lockdowns).toHaveLength(1);
    expect((await call("POST", "/lockdowns", { hours: 13 })).json.error).toBe("INVALID_DURATION");
    expect(saves).toHaveLength(2);
  });
});

describe("POST /contract/timezone", () => {
  it("TZ-01, TERM-10: from the next day on; the running day keeps its zone", async () => {
    const zone = "America/New_York";
    const { status, json: body } = await call("POST", "/timezone", { timezone: zone });
    expect(status).toBe(200);
    expect(saves[0]?.timezone).toMatchObject({ fromTz: TZ, toTz: zone, requestedAt: NOW });
    expect(body.contract.tz).toBe(TZ);
    expect(body.contract.nextZone).toMatchObject({ tz: zone });
    expect((await call("POST", "/timezone", { timezone: "Mars/Base" })).status).toBe(409);
  });
});
