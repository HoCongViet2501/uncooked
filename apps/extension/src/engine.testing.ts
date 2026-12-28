// A browser and a server for tests of the engine.
import { expect } from "vitest";
import { createEngine, type SyncBody, type Tab } from "./engine";
import type { Rule } from "./rules";
import { type Stored, SyncAnswer } from "./schemas";

export const PAGE = "chrome-extension://abc/blocked.html";
export const USER = "11111111-1111-4111-8111-111111111111";
export const DEVICE = "22222222-2222-4222-8222-222222222222";
export const TOKEN = "t".repeat(43);
/** For the uninstall page only (SIG-09). */
export const BYE = "b".repeat(43);
export const CONNECT = {
  type: "connect",
  userId: USER,
  deviceId: DEVICE,
  token: TOKEN,
  uninstallToken: BYE,
} as const;
export const MIN = 60_000;

/** 2027-01-05 in Asia/Ho_Chi_Minh, a window 20:00-22:00 with one task open or passed. */
export function answer(o: {
  now: string;
  status?: "scheduled" | "passed";
  debt?: boolean;
  used?: number;
  device?: number;
  active?: boolean;
  /** A session of the task, since 13:20Z if nothing else is said. */
  session?: { startedAt?: string; violations?: number; endedAt?: string; id?: string };
  allowed?: string[];
}): SyncAnswer {
  const passed = o.status === "passed";
  return SyncAnswer.parse({
    now: o.now,
    locale: "en",
    snapshot:
      o.active === false
        ? null
        : {
            contractStatus: "active",
            days: [
              {
                date: "2027-01-05",
                tz: "Asia/Ho_Chi_Minh",
                startsAt: "2027-01-04T21:00:00.000Z",
                endsAt: "2027-01-05T21:00:00.000Z",
                windows: [
                  {
                    id: "w1",
                    start: "20:00",
                    end: "22:00",
                    startsAt: "2027-01-05T13:00:00.000Z",
                    endsAt: "2027-01-05T15:00:00.000Z",
                    tasks: 1,
                  },
                ],
                quota: 1,
                quotaRef: 1,
              },
            ],
            tasks: [
              {
                id: "task",
                date: "2027-01-05",
                status: passed
                  ? "passed"
                  : o.session && !o.session.endedAt
                    ? "active"
                    : "scheduled",
                isDebt: o.debt === true,
                debtSince: o.debt === true ? "2027-01-04" : null,
                originTaskId: null,
                cancelReason: null,
                attempts: 0,
                createdAt: "2027-01-04T21:00:00.000Z",
                passedAt: passed ? "2027-01-05T13:10:00.000Z" : null,
                allowedDomains: o.allowed ?? [],
                submissions: passed
                  ? [
                      {
                        attemptNo: 1,
                        submittedAt: "2027-01-05T13:05:00.000Z",
                        verdict: "pass",
                        verdictAt: "2027-01-05T13:10:00.000Z",
                        verifier: "text",
                      },
                    ]
                  : [],
                timeboxMin: 40,
                quizVersion: 1,
              },
            ],
            sessions: o.session
              ? [
                  {
                    id: o.session.id ?? "s1",
                    taskId: "task",
                    startedAt: o.session.startedAt ?? "2027-01-05T13:20:00.000Z",
                    endedAt: o.session.endedAt ?? null,
                    violationCount: o.session.violations ?? 0,
                    overtimeAt: null,
                  },
                ]
              : [],
            lockdowns: [],
            unlocks: [],
            usage: [{ date: "2027-01-05", usedMin: o.used ?? 0, deviceMin: o.device ?? 0 }],
            budgetMin: 30,
            lists: { blockMode: "blacklist", blacklist: ["youtube.com"], whitelist: [] },
          },
    board: null,
  });
}

export function browser(at: string) {
  const b = {
    now: Date.parse(at),
    stored: undefined as unknown,
    rules: [] as Rule[],
    ruleCalls: 0,
    tabs: [] as Tab[],
    shown: [] as [number, string][],
    bodies: [] as { token: string; body: SyncBody }[],
    reply: { status: 500, json: null as unknown },
    offline: false,
    /** Holds the next answer of the server back until it resolves. */
    wait: Promise.resolve(),
    rulesFail: false,
    alarms: 0,
    /** Notices that were shown, by key. */
    notified: [] as [string, string][],
    notifyFails: false,
    exits: [] as (string | null)[],
    ids: 0,
    log: [] as string[],
  };
  const engine = createEngine(
    {
      now: () => b.now,
      load: async () => structuredClone(b.stored),
      save: async (s) => {
        b.stored = structuredClone(s);
      },
      schedule: async () => {
        b.alarms++;
      },
      setRules: async (rules) => {
        b.ruleCalls++;
        if (b.rulesFail) throw new Error("no");
        b.rules = rules;
      },
      tabs: async () => b.tabs,
      show: async (id, url) => {
        b.shown.push([id, url]);
        if (id === 99) throw new Error("tab closed");
        b.tabs = b.tabs.map((t) => (t.id === id ? { ...t, url } : t));
      },
      incognitoAllowed: async () => true,
      sync: async (token, body) => {
        b.bodies.push(structuredClone({ token, body }));
        if (b.offline) throw new Error("offline");
        const { reply, wait } = b;
        b.wait = Promise.resolve();
        await wait;
        return reply;
      },
      notify: async (key, message) => {
        if (b.notifyFails) throw new Error("no");
        b.notified.push([key, message]);
      },
      setExit: async (token) => {
        b.exits.push(token);
      },
      newId: () => `id${++b.ids}`,
      blockedPage: PAGE,
      log: (m) => b.log.push(m),
    },
    ["localhost"],
  );
  const say = (a: SyncAnswer) => {
    b.reply = { status: 200, json: a };
  };
  return { b, engine, say, stored: () => b.stored as Stored };
}

export const tab = (url: string, o: Partial<Tab> = {}): Tab => ({
  id: 1,
  url,
  watching: false,
  audible: false,
  ...o,
});

export async function connected(at: string, a: Omit<Parameters<typeof answer>[0], "now"> = {}) {
  const x = browser(at);
  x.say(answer({ now: new Date(at).toISOString(), ...a }));
  expect(await x.engine.outside(CONNECT)).toEqual({ ok: true });
  return x;
}
export const view = (
  x: { engine: ReturnType<typeof browser>["engine"] },
  host: string | null = null,
) => x.engine.inside({ type: "view", host, fresh: false });

export const IN_WINDOW = "2027-01-05T13:30:00Z";
