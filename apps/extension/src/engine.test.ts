import { describe, expect, it } from "vitest";
import { createEngine, type SyncBody, type Tab } from "./engine";
import type { Rule } from "./rules";
import { EMPTY, type Stored, SyncAnswer } from "./schemas";

const PAGE = "chrome-extension://abc/blocked.html";
const USER = "11111111-1111-4111-8111-111111111111";
const DEVICE = "22222222-2222-4222-8222-222222222222";
const TOKEN = "t".repeat(43);
const CONNECT = { type: "connect", userId: USER, deviceId: DEVICE, token: TOKEN } as const;
const MIN = 60_000;

/** 2027-01-05 in Asia/Ho_Chi_Minh, a window 20:00-22:00 with one task open or passed. */
function answer(o: {
  now: string;
  status?: "scheduled" | "passed";
  debt?: boolean;
  used?: number;
  device?: number;
  active?: boolean;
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
                status: passed ? "passed" : "scheduled",
                isDebt: o.debt === true,
                debtSince: o.debt === true ? "2027-01-04" : null,
                originTaskId: null,
                cancelReason: null,
                attempts: 0,
                createdAt: "2027-01-04T21:00:00.000Z",
                passedAt: passed ? "2027-01-05T13:10:00.000Z" : null,
                allowedDomains: [],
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
            sessions: [],
            lockdowns: [],
            unlocks: [],
            usage: [{ date: "2027-01-05", usedMin: o.used ?? 0, deviceMin: o.device ?? 0 }],
            budgetMin: 30,
            lists: { blockMode: "blacklist", blacklist: ["youtube.com"], whitelist: [] },
          },
    board: null,
  });
}

function browser(at: string) {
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

const tab = (url: string, o: Partial<Tab> = {}): Tab => ({
  id: 1,
  url,
  watching: false,
  audible: false,
  ...o,
});

async function connected(at: string, a: Omit<Parameters<typeof answer>[0], "now"> = {}) {
  const x = browser(at);
  x.say(answer({ now: new Date(at).toISOString(), ...a }));
  expect(await x.engine.outside(CONNECT)).toEqual({ ok: true });
  return x;
}
const view = (x: { engine: ReturnType<typeof browser>["engine"] }, host: string | null = null) =>
  x.engine.inside({ type: "view", host, fresh: false });

const IN_WINDOW = "2027-01-05T13:30:00Z";

describe("connection", () => {
  it("EXT-10: a new connection syncs at once with its token and sets the rules", async () => {
    const x = await connected(IN_WINDOW);
    expect(x.b.bodies).toEqual([{ token: TOKEN, body: { incognitoAllowed: true, usage: [] } }]);
    expect(x.b.rules).toHaveLength(2);
    expect(await x.engine.outside({ type: "hello" })).toEqual({
      userId: USER,
      deviceId: DEVICE,
      incognitoAllowed: true,
    });
  });

  it("EXT-10: hello never gives the token away", async () => {
    const x = await connected(IN_WINDOW);
    expect(JSON.stringify(await x.engine.outside({ type: "hello" }))).not.toContain(TOKEN);
  });

  it("EXT-10: a refused token ends the connection and takes the rules away", async () => {
    const x = await connected(IN_WINDOW);
    x.b.reply = { status: 401, json: null };
    await x.engine.outside({ type: "sync" });
    expect(x.b.rules).toEqual([]);
    expect(x.stored().connection).toBeNull();
    expect((await view(x)).connected).toBe(false);
  });

  it("another device starts from nothing; the same one keeps its minutes", async () => {
    const x = await connected(IN_WINDOW, { status: "passed" });
    x.b.tabs = [tab("https://youtube.com/", { watching: true })];
    await x.engine.tick();
    expect(x.stored().minutes).toEqual([{ date: "2027-01-05", minutes: 1 }]);
    await x.engine.outside({ ...CONNECT, token: "u".repeat(43) });
    expect(x.stored().minutes).toHaveLength(1);
    await x.engine.outside({ ...CONNECT, deviceId: USER });
    expect(x.stored().minutes).toEqual([]);
  });

  it("a new connection is not lost to a sync that was still waiting", async () => {
    const x = await connected(IN_WINDOW);
    let go = () => {};
    x.b.wait = new Promise((resolve) => {
      go = resolve;
    });
    const old = x.engine.outside({ type: "sync" });
    const next = x.engine.outside({ ...CONNECT, deviceId: USER });
    await new Promise((r) => setTimeout(r, 5));
    go();
    await Promise.all([old, next]);
    expect(x.stored().connection?.deviceId).toBe(USER);
  });

  it("EXT-03: no contract, no rules", async () => {
    const x = await connected(IN_WINDOW);
    x.say(answer({ now: "2027-01-05T13:30:00.000Z", active: false }));
    await x.engine.outside({ type: "sync" });
    expect(x.b.rules).toEqual([]);
    expect(await view(x, "youtube.com")).toMatchObject({ status: "FREE", hostBlocked: false });
  });
});

describe("offline", () => {
  it("EXT-04: the lock starts and ends by the snapshot without the server", async () => {
    const x = await connected("2027-01-05T12:58:00Z");
    expect(x.b.rules).toEqual([]);
    x.b.offline = true;
    x.b.now += 2 * MIN;
    await x.engine.tick();
    expect(x.b.rules).toHaveLength(2);
    x.b.now = Date.parse("2027-01-05T15:00:00Z");
    await x.engine.tick();
    expect(x.b.rules).toEqual([]);
  });

  it("EXT-04: a wrong clock on the computer changes nothing", async () => {
    const x = browser("2027-01-05T03:00:00Z");
    x.say(answer({ now: "2027-01-05T13:30:00.000Z" }));
    await x.engine.outside(CONNECT);
    expect(await view(x)).toMatchObject({
      now: "2027-01-05T13:30:00.000Z",
      status: "WINDOW_LOCK",
      endsAt: "2027-01-05T15:00:00.000Z",
      tz: "Asia/Ho_Chi_Minh",
    });
  });

  it("EXT-04: setting the clock back neither stops the lock nor keeps it", async () => {
    for (const offline of [false, true]) {
      const x = await connected("2027-01-05T12:59:00Z");
      x.b.offline = offline;
      // Chrome holds the alarm back until its old time comes again: only a tab event is left.
      x.b.now -= 5 * 60 * MIN;
      await x.engine.navigated(1, "https://example.org/");
      expect(x.b.alarms).toBe(1);
      x.b.now += MIN;
      x.say(answer({ now: "2027-01-05T13:00:00.000Z" }));
      await x.engine.tick();
      expect(x.b.rules).toHaveLength(2);
      x.b.now += 120 * MIN;
      x.say(answer({ now: "2027-01-05T15:00:00.000Z" }));
      await x.engine.tick();
      expect(x.b.rules).toEqual([]);
    }
  });

  it("EXT-04: a tab event catches up when the minutes stopped, and only then", async () => {
    const x = await connected("2027-01-05T12:50:00Z");
    await x.engine.wake();
    expect(x.b.alarms).toBe(0);
    x.b.offline = true;
    x.b.now += 20 * MIN;
    await Promise.all([x.engine.wake(), x.engine.wake()]);
    expect(x.b.rules).toHaveLength(2);
    expect(x.b.bodies).toHaveLength(2);
  });

  it("a server that keeps failing is asked no more often than one that works", async () => {
    const x = await connected(IN_WINDOW);
    x.b.reply = { status: 500, json: null };
    for (let i = 0; i < 30; i++) {
      x.b.now += MIN;
      await x.engine.tick();
      await x.engine.inside({ type: "view", host: null, fresh: true });
    }
    // The blocked page may ask in between: at most once each 15 seconds, here once a minute.
    expect(x.b.bodies.length).toBeLessThanOrEqual(31);
    const before = x.b.bodies.length;
    for (let i = 0; i < 30; i++) {
      x.b.now += MIN;
      await x.engine.tick();
    }
    expect(x.b.bodies.length - before).toBe(6);
  });

  it("asks again at the next minute after the network was away", async () => {
    const x = await connected(IN_WINDOW);
    x.b.offline = true;
    x.b.now += 5 * MIN;
    await x.engine.tick();
    x.b.offline = false;
    x.b.now += MIN;
    x.say(answer({ now: "2027-01-05T13:36:00.000Z", active: false }));
    await x.engine.tick();
    expect(x.b.rules).toEqual([]);
  });

  it("EXT-04: a failed or unreadable answer keeps the last snapshot", async () => {
    const x = await connected(IN_WINDOW);
    for (const reply of [
      { status: 503, json: null },
      { status: 200, json: { now: "soon" } },
    ]) {
      x.b.reply = reply;
      await x.engine.outside({ type: "sync" });
      expect((await view(x)).status).toBe("WINDOW_LOCK");
    }
    expect(x.b.log).toEqual(["sync failed: 503", "sync failed: 200"]);
  });
});

describe("minutes", () => {
  it("EXT-06: one minute per tick while a listed page is watched or heard", async () => {
    const x = await connected(IN_WINDOW, { status: "passed" });
    const watch = async (...tabs: Tab[]) => {
      x.b.tabs = tabs;
      x.b.now += MIN;
      await x.engine.tick();
      return (await view(x)).usedMin;
    };
    expect(await watch(tab("https://www.youtube.com/", { watching: true }))).toBe(1);
    expect(await watch(tab("https://www.youtube.com/"))).toBe(1);
    expect(
      await watch(
        tab("https://www.youtube.com/", { audible: true }),
        tab("https://youtube.com/", { id: 2, watching: true }),
      ),
    ).toBe(2);
    expect(await watch(tab("https://example.org/", { watching: true }))).toBe(2);
  });

  it("EXT-06: two alarms within one minute count once", async () => {
    const x = await connected(IN_WINDOW, { status: "passed" });
    x.b.tabs = [tab("https://youtube.com/", { watching: true })];
    await Promise.all([x.engine.tick(), x.engine.tick()]);
    x.b.now += 20_000;
    await x.engine.tick();
    expect((await view(x)).usedMin).toBe(1);
  });

  it("EXT-07: reports the last three days, the server takes no more than four", async () => {
    const x = await connected(IN_WINDOW, { status: "passed" });
    const old = ["2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04"];
    x.b.stored = { ...x.stored(), minutes: old.map((date) => ({ date, minutes: 9 })) };
    x.b.tabs = [tab("https://youtube.com/", { watching: true })];
    await x.engine.tick();
    expect(x.stored().minutes.map((m) => m.date)).toEqual([
      "2027-01-03",
      "2027-01-04",
      "2027-01-05",
    ]);
  });

  it("EXT-06: the last minute locks and moves the open page away", async () => {
    const x = await connected(IN_WINDOW, { status: "passed", used: 29 });
    x.b.tabs = [tab("https://youtube.com/watch?v=1", { watching: true })];
    await x.engine.tick();
    expect(await view(x, "youtube.com")).toMatchObject({ usedMin: 30, hostBlocked: true });
    expect(x.b.shown).toEqual([[1, `${PAGE}?d=youtube.com`]]);
  });

  it("EXT-07: other devices add up, and what the server knows is not added twice", async () => {
    const x = await connected(IN_WINDOW, { status: "passed", used: 10, device: 4 });
    x.b.tabs = [tab("https://youtube.com/", { watching: true })];
    await x.engine.tick();
    // This browser had 4 of the 10.
    expect(x.stored().minutes).toEqual([{ date: "2027-01-05", minutes: 5 }]);
    expect((await view(x)).usedMin).toBe(11);
    x.say(answer({ now: "2027-01-05T13:30:00.000Z", status: "passed", used: 13, device: 5 }));
    await x.engine.outside({ type: "sync" });
    expect(x.b.bodies.at(-1)?.body.usage).toEqual([{ date: "2027-01-05", minutes: 5 }]);
    expect((await view(x)).usedMin).toBe(13);
  });
});

describe("rules and open tabs", () => {
  it("EXT-08: open pages on a blocked domain move, the others stay", async () => {
    const x = await connected("2027-01-05T12:59:00Z");
    x.b.tabs = [
      tab("https://m.youtube.com/a?b=c", { id: 1 }),
      tab("https://example.org/", { id: 2 }),
      tab("chrome://settings", { id: 3 }),
      tab("https://youtube.com/", { id: 99 }),
      tab("https://youtube.com/", { id: 5 }),
    ];
    x.b.now += MIN;
    await x.engine.tick();
    expect(x.b.shown.map(([id]) => id)).toEqual([1, 99, 5]);
    expect(x.b.shown[0]?.[1]).toBe(`${PAGE}?d=m.youtube.com`);
  });

  it("EXT-08: a blocked page that opens past the rules moves too", async () => {
    const x = await connected(IN_WINDOW);
    await x.engine.navigated(7, "https://example.org/");
    await x.engine.navigated(8, "https://youtube.com/watch?v=1");
    expect(x.b.shown).toEqual([[8, `${PAGE}?d=youtube.com`]]);
  });

  it("the blocked page asks the server first, but not again and again", async () => {
    const x = await connected("2027-01-05T12:59:00Z");
    const ask = () => x.engine.inside({ type: "view", host: "youtube.com", fresh: true });
    await ask();
    expect(x.b.bodies).toHaveLength(1);
    x.b.now += MIN;
    x.say(answer({ now: "2027-01-05T13:00:00.000Z" }));
    expect((await ask()).hostBlocked).toBe(true);
    await ask();
    expect(x.b.bodies).toHaveLength(2);
  });

  it("sets rules only when they change, again after a start and after a failure", async () => {
    const x = await connected(IN_WINDOW);
    const calls = x.b.ruleCalls;
    x.b.now += MIN;
    await x.engine.tick();
    expect(x.b.ruleCalls).toBe(calls);
    x.b.rules = [];
    await x.engine.start();
    expect(x.b.rules).toHaveLength(2);

    x.say(answer({ now: "2027-01-05T13:31:00.000Z", active: false }));
    x.b.rulesFail = true;
    await x.engine.outside({ type: "sync" });
    x.b.rulesFail = false;
    x.b.now += MIN;
    await x.engine.tick();
    expect(x.b.rules).toEqual([]);
  });

  it("asks the server every 5 minutes, not every minute", async () => {
    const x = await connected(IN_WINDOW);
    for (let i = 0; i < 10; i++) {
      x.b.now += MIN;
      x.say(answer({ now: new Date(x.b.now).toISOString() }));
      await x.engine.tick();
    }
    expect(x.b.bodies).toHaveLength(3);
  });

  it("EXT-08: a dot at the end of the host is the same site", async () => {
    const x = await connected("2027-01-05T12:59:00Z");
    x.b.tabs = [tab("https://youtube.com./", { id: 1 })];
    x.b.now += MIN;
    await x.engine.tick();
    expect(x.b.shown).toHaveLength(1);
  });

  it("does nothing without a connection", async () => {
    const x = browser(IN_WINDOW);
    await x.engine.start();
    await x.engine.tick();
    expect(x.b.bodies).toEqual([]);
    expect(x.b.rules).toEqual([]);
    expect(await x.engine.outside({ type: "hello" })).toMatchObject({ userId: null });
  });
});

describe("what is stored", () => {
  it("keeps the connection when an old version left something unreadable", async () => {
    const x = browser(IN_WINDOW);
    x.b.stored = {
      ...EMPTY,
      connection: { userId: USER, deviceId: DEVICE, token: TOKEN },
      snapshot: { old: true },
    };
    x.say(answer({ now: "2027-01-05T13:30:00.000Z" }));
    await x.engine.start();
    expect(x.b.bodies).toHaveLength(1);
    expect(x.b.rules).toHaveLength(2);
  });

  it("CLAUDE.md rule 9: no address of an open tab is stored", async () => {
    const x = await connected(IN_WINDOW, { status: "passed" });
    x.b.tabs = [tab("https://youtube.com/watch?v=private", { watching: true })];
    await x.engine.tick();
    expect(JSON.stringify(x.b.stored)).not.toContain("private");
    expect(JSON.stringify(x.b.bodies)).not.toContain("youtube");
  });
});
