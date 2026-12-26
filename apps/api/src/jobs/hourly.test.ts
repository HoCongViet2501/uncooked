import { EMAIL, PLANNER, REPORT } from "@repo/config";
import type { CoreEvent } from "@repo/core";
import { beforeEach, describe, expect, it } from "vitest";
import { runHourly } from "./hourly";
import { recordLateStarts } from "./late-start";
import { parseOutbox } from "./outbox-store";
import { WeekRow } from "./report-store";
import { DueRow, LateRow, readRows, SilentRow, type WatchStore } from "./watch-store";

const TZ = "Asia/Ho_Chi_Minh";
/** Rows as Postgres returns them inside jsonb: offsets instead of "Z". */
const day = (date: string, over: object = {}) => {
  const utc = (time: string) => `${date}T${time}+00:00`;
  const before = new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  return {
    date,
    tz: TZ,
    startsAt: `${before}T17:00:00+00:00`,
    endsAt: utc("17:00:00"),
    windows: [
      {
        id: `w-${date}`,
        start: "20:00",
        end: "21:30",
        startsAt: `${date}T13:00:00.000Z`,
        endsAt: `${date}T14:30:00.000Z`,
        tasks: 2,
      },
    ],
    quota: 2,
    quotaRef: 2,
    planAfter: null,
    plannedAt: `${before}T17:11:00+00:00`,
    settledAt: null,
    quotaMet: null,
    streakAfter: null,
    ...over,
  };
};
/** The first three were settled on time. */
const FOUR_DAYS = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"].map((date) =>
  day(date, date < "2026-12-10" ? { settledAt: `${date}T17:03:00+00:00` } : {}),
);
const change = (id: string, over: object = {}) => ({
  id,
  group: "schedule",
  kind: "relax",
  ops: [{ op: "removeWindow", windowId: "w2" }],
  requestedAt: "2026-12-04T03:00:00+00:00",
  effectiveAt: "2026-12-07T17:00:00+00:00",
  appliedAt: null,
  cancelledAt: null,
  ...over,
});
/** 1.5 hours every evening until the end of March. */
const due = (over: object = {}) => ({
  contractId: "c1",
  userId: "u1",
  revision: 7,
  signedAt: "2026-12-01T03:00:00+00:00",
  playbook: { slug: "dev-leetcode", version: 1 },
  goal: {},
  level: null,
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
  changes: [change("x1")],
  timezoneChanges: [],
  protectedBlocks: [],
  estimate: { minHours: 40, maxHours: 60, why: "secret words" },
  worked: [],
  ...over,
});
const silent = (over: object = {}) => ({
  contractId: "c1",
  userId: "u1",
  revision: 7,
  signedAt: "2026-12-01T03:00:00+00:00",
  lastWarningSentAt: null,
  lastHeartbeatAt: "2026-12-07T13:05:00+00:00",
  days: [day("2026-12-07")],
  ...over,
});
/** Two tasks every day from Monday the 7th to Sunday the 13th, 1.5 hours each day; one is not done. */
const week = (over: object = {}) => ({
  ...due({ changes: [] }),
  sunday: "2026-12-13",
  firstDay: "2026-12-07",
  worked: [7, 8, 9, 10, 11, 12, 13].map((d) => ({
    date: `2026-12-${String(d).padStart(2, "0")}`,
    hours: 1.5,
    quota: 2,
    passed: d === 9 ? 1 : 2,
  })),
  debts: 1,
  violations: 3,
  leisureMin: 95,
  timeboxes: { count: 2, minutes: 81 },
  ...over,
});
const late = (over: object = {}) => ({
  contractId: "c1",
  userId: "u1",
  day: day("2026-12-07"),
  tasks: [
    {
      id: "t1",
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
    },
  ],
  sessions: [],
  ...over,
});

let now: string;
let raw: { due: unknown[]; silent: unknown[]; late: unknown[] };
let calls: [string, ...unknown[]][];
let broken: string[];
let accept: boolean;
let events: [string, CoreEvent["type"]][];
let logs: [string, Record<string, unknown>][];
/** Rows of claim_emails. */
let mail: unknown[];
let weeks: unknown[];
let deps: Parameters<typeof runHourly>[0];
const called = (name: string) => calls.filter(([n]) => n === name).map(([, ...args]) => args);

beforeEach(() => {
  now = "2026-12-08T01:07:00.000Z";
  raw = { due: [], silent: [], late: [] };
  calls = [];
  broken = [];
  accept = true;
  events = [];
  logs = [];
  const store: WatchStore = {
    dueChanges: async (...args) => {
      calls.push(["dueChanges", ...args]);
      return readRows(DueRow, raw.due, (id) => broken.push(id));
    },
    saveChanges: async (...args) => {
      calls.push(["saveChanges", ...args]);
      if (args[0] === "down") throw new Error("down");
      return accept;
    },
    silent: async (...args) => {
      calls.push(["silent", ...args]);
      return readRows(SilentRow, raw.silent, (id) => broken.push(id));
    },
    recordGaps: async (...args) => {
      calls.push(["recordGaps", ...args]);
    },
    abandon: async (...args) => {
      calls.push(["abandon", ...args]);
      if (args[0] === "down") throw new Error("down");
      return accept;
    },
    late: async (...args) => {
      calls.push(["late", ...args]);
      return readRows(LateRow, raw.late, (id) => broken.push(id));
    },
    recordLateStarts: async (...args) => {
      calls.push(["recordLateStarts", ...args]);
    },
  };
  deps = {
    store,
    now: () => now,
    emit: (id, list) =>
      events.push(...list.map((e) => [id, e.type] as [string, CoreEvent["type"]])),
    log: (message, info) => logs.push([message, info]),
    reports: {
      weekEnds: async (...args) => {
        calls.push(["weekEnds", ...args]);
        return readRows(WeekRow, weeks, (id) => broken.push(id));
      },
      save: async (...args) => {
        calls.push(["saveReports", ...args]);
        return args[0].length;
      },
    },
    email: {
      outbox: {
        claim: async (...args) => {
          calls.push(["claim", ...args]);
          return parseOutbox(mail, () => {});
        },
        finish: async (...args) => {
          calls.push(["finish", ...args]);
        },
      },
      send: async ({ id }) => {
        calls.push(["send", id]);
        return { outcome: "sent" };
      },
    },
  };
  mail = [];
  weeks = [];
});

const lastWarning = (id: string) => ({
  id,
  kind: "LAST_WARNING",
  locale: "vi",
  to: "a@b.example",
  signedAgain: false,
  contract: {
    status: "abandoned",
    signedAt: "2026-12-01T03:00:00+00:00",
    lastWarningSentAt: "2026-12-08T01:07:00+00:00",
    work: { signedAt: "2026-12-01T03:00:00+00:00", sessions: [], passed: 0, debts: 0, streak: 0 },
  },
});

describe("weekly reports", () => {
  const saved = () => called("saveReports")[0]?.[0] as Record<string, unknown>[];

  it("REP-01, REP-07: stores the week that ended, in one call, after the watchdog", async () => {
    weeks = [week(), week({ contractId: "c2", estimate: null })];
    await runHourly(deps);
    expect(calls.map(([name]) => name).slice(0, 4)).toEqual([
      "dueChanges",
      "silent",
      "weekEnds",
      "saveReports",
    ]);
    expect(called("weekEnds")).toEqual([[now]]);
    expect(saved()).toEqual([
      {
        contractId: "c1",
        weekStart: "2026-12-07",
        stats: {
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
        },
        // 50 hours less 9.75 at 9.75 hours a week: 28.9 days.
        forecast: { date: "2027-01-11", lateDays: -79 },
      },
      expect.objectContaining({ contractId: "c2", forecast: null }),
    ]);
    expect(logs).toContainEqual(["job", { kind: "reports", result: 2 }]);
  });

  it("REP-05: against the deadline in force, not one that is only asked for", async () => {
    const until = (deadline: string, effectiveAt: string) =>
      change("x1", { ops: [{ op: "set", field: "deadline", value: deadline }], effectiveAt });
    now = "2026-12-13T17:07:00.000Z";
    weeks = [
      week({ changes: [until("2027-01-01", "2026-12-12T17:00:00+00:00")] }),
      week({ changes: [until("2027-01-01", "2026-12-20T17:00:00+00:00")] }),
    ];
    await runHourly(deps);
    expect(saved().map((r) => (r.forecast as { lateDays: number }).lateDays)).toEqual([10, -79]);
  });

  it("REP-07: nothing to write without a week that ended", async () => {
    await runHourly(deps);
    expect(called("saveReports")).toEqual([]);
  });

  it("JOB-07: one row that cannot be read or counted does not cost the others theirs", async () => {
    const ops = [{ op: "addDomain", list: "secret", domain: "secret.example" }];
    weeks = [
      week({ contractId: "odd", sunday: "secret" }),
      week({ contractId: "bad", changes: [change("x1", { ops })] }),
      week(),
    ];
    mail = [lastWarning("n1")];
    await runHourly(deps);
    expect(broken).toEqual(["odd"]);
    expect(saved().map((r) => r.contractId)).toEqual(["c1"]);
    expect(logs).toContainEqual(["job failed", expect.objectContaining({ contractId: "bad" })]);
    expect(called("send")).toHaveLength(1);
    expect(JSON.stringify(logs)).not.toContain("secret");
  });
});

describe("apply-changes", () => {
  it("JOB-01, CHG-05: marks what is due, and leaves the rest alone", async () => {
    raw.due = [
      due({
        changes: [
          change("x1"),
          change("x2", { cancelledAt: "2026-12-05T00:00:00+00:00" }),
          change("x3", { effectiveAt: "2026-12-09T17:00:00+00:00" }),
          change("x4", { appliedAt: "2026-12-07T17:07:00+00:00" }),
        ],
      }),
    ];
    await runHourly(deps);
    expect(called("saveChanges")).toEqual([["c1", 7, ["x1"], now, expect.anything()]]);
    expect(events).toEqual([["c1", "CHANGE_APPLIED"]]);
  });

  it("JOB-02: the plan is checked with the terms in force and the hours of the onboarding", async () => {
    raw.due = [due()];
    await runHourly(deps);
    const [saved] = called("saveChanges");
    const feasibility = saved?.[4] as { committedHours: number };
    expect(feasibility).toEqual({
      verdict: "ok",
      reason: null,
      committedHours: expect.any(Number),
      minHours: 40,
      maxHours: 60,
    });
    raw.due = [due({ changes: [change("x1", { ops: [] })] })];
    await runHourly(deps);
    const all = called("saveChanges")[1]?.[4] as { committedHours: number };
    // 16 Tuesdays from 2026-12-09 on, 1.5 hours each, less the rest days of an average length.
    expect(all.committedHours - feasibility.committedHours).toBeCloseTo(24);
  });

  it("JOB-02: counts from tomorrow in the zone of the user", async () => {
    now = "2026-12-08T17:07:00.000Z"; // already the 9th in Vietnam
    raw.due = [due()];
    await runHourly(deps);
    // 112 days without Tuesdays, 1.5 hours each, less 2 rest days in 30.
    expect(called("saveChanges")[0]?.[4]).toMatchObject({
      committedHours: expect.closeTo(144 - 11.2),
    });
  });

  it("JOB-02: too few hours are stored, never refused; without an estimate there is no result", async () => {
    raw.due = [due({ estimate: { minHours: 4000, maxHours: 5000 } })];
    await runHourly(deps);
    raw.due = [due({ estimate: null })];
    await runHourly(deps);
    raw.due = [due({ changes: [change("x1", { group: "blocking", ops: [] })] })];
    await runHourly(deps);
    const [first, ...others] = called("saveChanges").map((args) => args[4]);
    expect(first).toMatchObject({ verdict: "reject", reason: "INSUFFICIENT_HOURS" });
    expect(others).toEqual([null, null]);
  });

  it("JOB-02: hours that were worked count, so being on schedule stays feasible", async () => {
    const estimate = { minHours: 200, maxHours: 260 };
    raw.due = [due({ estimate })];
    await runHourly(deps);
    raw.due = [due({ estimate, worked: [{ hours: 90, quota: 2, passed: 2 }] })];
    await runHourly(deps);
    const [without, on] = called("saveChanges").map((args) => args[4]);
    expect(without).toMatchObject({ verdict: "reject", reason: "INSUFFICIENT_HOURS" });
    expect(on).toMatchObject({ verdict: "ok_with_warning", minHours: 110, maxHours: 170 });
  });

  it("JOB-01: somebody else wrote meanwhile: nothing is announced", async () => {
    raw.due = [due()];
    accept = false;
    await runHourly(deps);
    expect(events).toEqual([]);
  });
});

describe("watchdog", () => {
  it("JOB-03, HB-01: stores a gap that still runs, all in one write", async () => {
    now = "2026-12-07T13:25:00.000Z";
    raw.silent = [silent(), silent({ contractId: "c2", userId: "u2" })];
    await runHourly(deps);
    const gapStartedAt = "2026-12-07T13:05:00.000Z";
    expect(called("recordGaps")).toEqual([
      [
        [
          { userId: "u1", gapStartedAt },
          { userId: "u2", gapStartedAt },
        ],
        now,
      ],
    ]);
    expect(called("abandon")).toEqual([]);
    // SQL gets the limits of core.
    expect(called("silent")).toEqual([
      [now, "2026-12-07T13:10:00.000Z", "2026-12-04T13:25:00.000Z"],
    ]);
  });

  it("JOB-03: writes nothing when nothing was found", async () => {
    raw.silent = [silent({ days: [day("2026-12-07", { plannedAt: null })] })];
    await runHourly(deps);
    expect(calls.map(([name]) => name)).toEqual(["dueChanges", "silent", "weekEnds", "claim"]);
  });

  const GONE = {
    days: FOUR_DAYS,
  };
  it("JOB-04, HB-02: gives up after 72 hours, with what it knew", async () => {
    now = "2026-12-10T13:07:00.000Z";
    raw.silent = [silent(GONE)];
    await runHourly(deps);
    expect(called("abandon")).toEqual([["c1", 7, "2026-12-07T13:05:00.000Z", now]]);
    expect(events).toEqual([
      ["c1", "CONTRACT_ABANDONED"],
      ["c1", "LAST_WARNING"],
    ]);
    accept = false;
    await runHourly(deps);
    expect(events).toHaveLength(2);
  });

  it("JOB-04: no more than one run may write; the rest waits an hour", async () => {
    now = "2026-12-10T13:07:00.000Z";
    raw.silent = Array.from({ length: PLANNER.BATCH.ABANDON + 1 }, (_, i) =>
      silent({ ...GONE, contractId: `c${i}` }),
    );
    await runHourly(deps);
    expect(called("abandon")).toHaveLength(PLANNER.BATCH.ABANDON);
  });
});

describe("late starts", () => {
  it("JOB-05: stores the windows nobody started, in one write", async () => {
    now = "2026-12-07T13:30:00.000Z";
    const inTime = {
      id: "s1",
      taskId: "t1",
      startedAt: "2026-12-07T12:50:00+00:00",
      endedAt: "2026-12-07T13:10:00+00:00",
      violationCount: 0,
      overtimeAt: null,
    };
    raw.late = [late(), late({ userId: "u2", sessions: [inTime] })];
    await recordLateStarts(deps);
    expect(called("late")).toEqual([[now, "2026-12-07T13:00:00.000Z"]]);
    expect(called("recordLateStarts")).toEqual([
      [[{ userId: "u1", date: "2026-12-07", windowId: "w-2026-12-07" }], now],
    ]);
    calls = [];
    raw.late = [];
    await recordLateStarts(deps);
    expect(called("recordLateStarts")).toEqual([]);
  });

  it("JOB-05: a failure is logged and stops nothing else of the run", async () => {
    deps.store.late = async () => {
      throw new Error("down");
    };
    await recordLateStarts(deps);
    expect(logs).toEqual([["job failed", { kind: "late-start", reason: "Error: down" }]]);
  });
});

describe("the hourly run", () => {
  it("one broken contract stops neither the others nor the next job", async () => {
    now = "2026-12-10T13:07:00.000Z";
    raw.due = [{ contractId: "bad" }, due({ contractId: "down" }), due({ contractId: "c2" })];
    const days = FOUR_DAYS;
    raw.silent = [{}, silent({ contractId: "down", days }), silent({ contractId: "c3", days })];
    await runHourly(deps);
    expect(broken).toEqual(["bad", "unknown"]);
    expect(called("saveChanges").map(([id]) => id)).toEqual(["down", "c2"]);
    expect(called("abandon").map(([id]) => id)).toEqual(["down", "c3"]);
    expect(logs.filter(([m]) => m === "job failed")).toHaveLength(2);
    // Neither the words of the AI nor anything else of the user gets into the logs.
    expect(JSON.stringify(logs)).not.toContain("secret");
  });

  it("a job that cannot even read does not stop the next one", async () => {
    deps.store.dueChanges = async () => {
      throw new Error("down");
    };
    await runHourly(deps);
    expect(called("silent")).toHaveLength(1);
  });

  it("OUT-07: mail goes out after the watchdog, which may have added some", async () => {
    mail = [lastWarning("n1")];
    await runHourly(deps);
    expect(calls.map(([name]) => name)).toEqual([
      "dueChanges",
      "silent",
      "weekEnds",
      "claim",
      "send",
      "finish",
    ]);
    expect(logs).toContainEqual(["job", { kind: "emails", result: 1 }]);
  });

  it("OUT-07: without an account nothing is taken out of the outbox", async () => {
    await runHourly({ ...deps, email: null });
    expect(called("claim")).toEqual([]);
  });

  it("stays within the 50 subrequests of a free Worker", async () => {
    now = "2026-12-10T13:07:00.000Z";
    const { APPLY, ABANDON } = PLANNER.BATCH;
    const many = <T>(n: number, row: (contractId: string) => T) =>
      Array.from({ length: n }, (_, i) => row(`c${i}`));
    const days = FOUR_DAYS;
    raw.due = many(APPLY, (contractId) => due({ contractId }));
    raw.silent = many(ABANDON + 5, (contractId) => silent({ contractId, days }));
    mail = many(EMAIL.BATCH, lastWarning);
    weeks = many(REPORT.BATCH, (contractId) => week({ contractId }));
    await runHourly(deps);
    expect(calls).toHaveLength(2 + 1 + APPLY + ABANDON + 2 + 1 + EMAIL.BATCH + 1);
    expect(calls.length).toBeLessThan(50);
  });
});
