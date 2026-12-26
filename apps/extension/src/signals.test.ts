import { EXTENSION } from "@repo/config";
import { describe, expect, it } from "vitest";
import {
  answer,
  BYE,
  browser,
  CONNECT,
  connected,
  DEVICE,
  IN_WINDOW,
  MIN,
  PAGE,
  tab,
  USER,
} from "./engine.testing";

type X = Awaited<ReturnType<typeof connected>>;
const REDIRECTED = `${PAGE}?d=www.youtube.com`;
const working = async (o: Parameters<typeof connected>[1] = {}) => {
  const x = await connected(IN_WINDOW, { session: {}, ...o });
  // What the user looks at.
  x.b.tabs = [tab("about:blank", { watching: true })];
  return x;
};
const sent = (x: X) => x.b.bodies.flatMap((b) => b.body.offTask);
const later = async (x: X, minutes: number) => {
  x.b.now += minutes * MIN;
};
const kept = (x: X) => x.stored().offTask;

describe("off-task visits", () => {
  it("SIG-01, SIG-02, SIG-05: a page that the rules sent away is reported at once, by its entry", async () => {
    const x = await working();
    x.say(answer({ now: "2027-01-05T13:30:00.000Z", session: { violations: 1 } }));
    await x.engine.navigated(1, REDIRECTED);
    expect(sent(x)).toEqual([{ id: "id1", domain: "youtube.com", at: "2027-01-05T13:30:00.000Z" }]);
    expect(x.b.bodies).toHaveLength(2);
    expect(x.b.shown).toEqual([]);
    expect(x.b.notified).toEqual([
      ["off_task:id1", "youtube.com is not in the recipe. Left the kitchen 1/3."],
    ]);
  });

  it("SIG-02: what the extension moved itself, a reload of its page and other sites do not count", async () => {
    const x = await working();
    for (const url of [
      `${REDIRECTED}&m=1`,
      PAGE,
      `${PAGE}?d=`,
      "https://example.org/",
      "about:blank",
    ])
      await x.engine.navigated(1, url);
    expect(x.b.bodies).toHaveLength(1);
    expect(kept(x)).toEqual([]);
  });

  it("SIG-02: a page that got past the rules counts once and moves", async () => {
    const x = await working();
    await x.engine.navigated(1, "https://youtube.com/watch?v=private");
    const [, to] = x.b.shown[0] ?? [];
    await x.engine.navigated(1, to ?? "");
    expect(x.b.shown).toHaveLength(1);
    expect(kept(x)).toHaveLength(1);
    expect(JSON.stringify([x.b.stored, x.b.bodies])).not.toContain("private");
  });

  it("SIG-02: outside the window: a tab that was open counts when it comes to the front", async () => {
    const session = { startedAt: "2027-01-05T15:50:00.000Z" };
    const x = await connected("2027-01-05T16:00:00Z", { session });
    expect(x.b.rules).toEqual([]);
    x.b.tabs = [tab("https://youtube.com/")];
    await x.engine.activated();
    expect(kept(x)).toEqual([]);
    x.b.tabs = [tab("https://youtube.com/", { watching: true })];
    await x.engine.activated();
    expect(kept(x)).toMatchObject([{ sessionId: "s1", domain: "youtube.com" }]);
    expect(x.b.shown).toEqual([]);
  });

  it("SIG-02, SIG-03: still watching counts again after 5 minutes, not every minute", async () => {
    const x = await working();
    // A tab that cannot be moved.
    x.b.tabs = [tab("https://youtube.com/", { id: 99, watching: true })];
    for (let i = 0; i < 6; i++) {
      await later(x, 1);
      x.say(answer({ now: new Date(x.b.now).toISOString(), session: { violations: 1 } }));
      await x.engine.tick();
    }
    expect(new Set(sent(x).map((v) => v.id)).size).toBe(2);
  });

  it("SIG-02: a tab in the background that changes its address by itself never counts", async () => {
    const session = { startedAt: "2027-01-05T15:50:00.000Z" };
    const x = await connected("2027-01-05T16:00:00Z", { session });
    x.b.tabs = [
      tab("https://docs.test/", { watching: true }),
      tab("https://youtube.com/watch?v=1", { id: 2, audible: true }),
    ];
    for (let i = 0; i < 3; i++) {
      await x.engine.navigated(2, `https://youtube.com/watch?v=${i}`);
      await later(x, 5);
    }
    expect(kept(x)).toEqual([]);
    expect(x.b.notified.filter(([key]) => key.startsWith("off_task"))).toEqual([]);
  });

  it("SIG-04: a visit is kept before it is sent, in case the browser closes", async () => {
    const x = await working();
    let before: unknown;
    x.b.wait = new Promise((resolve) => {
      setTimeout(() => {
        before = structuredClone(x.b.stored);
        resolve();
      }, 5);
    });
    await x.engine.navigated(1, REDIRECTED);
    expect(before).toMatchObject({ offTask: [{ id: "id1", sent: false }] });
  });

  it("SIG-07: no count that makes no sense: refused by the server, or past the limit", async () => {
    const refused = await working();
    refused.say(answer({ now: "2027-01-05T13:30:00.000Z", session: {} }));
    await refused.engine.navigated(1, REDIRECTED);
    expect(refused.b.notified).toEqual([]);

    const offline = await working({ session: { violations: 2 } });
    offline.b.offline = true;
    for (let i = 0; i < 3; i++) {
      await offline.engine.navigated(1, REDIRECTED);
      await later(offline, 5);
    }
    const off = offline.b.notified.filter(([key]) => key.startsWith("off_task"));
    expect(off).toHaveLength(1);
    expect(off[0]?.[1]).toContain("3/3");
  });

  it("SIG-08: a session that was voided by a late report is told", async () => {
    const x = await working();
    x.b.now += 45 * MIN;
    x.say(
      answer({
        now: new Date(x.b.now).toISOString(),
        session: { violations: 3, endedAt: "2027-01-05T13:31:00.000Z" },
      }),
    );
    await x.engine.outside({ type: "sync" });
    await x.engine.outside({ type: "sync" });
    expect(x.b.notified.filter(([key]) => key === "session_voided:s1")).toHaveLength(1);
  });

  it("SIG-03: the same site twice in 5 minutes is one visit", async () => {
    const x = await working();
    await Promise.all([x.engine.navigated(1, REDIRECTED), x.engine.navigated(1, REDIRECTED)]);
    await later(x, 4);
    await x.engine.navigated(1, REDIRECTED);
    expect(kept(x)).toHaveLength(1);
    await later(x, 1);
    await x.engine.navigated(1, REDIRECTED);
    expect(kept(x)).toHaveLength(2);
  });

  it("SIG-01, SESS-06: not without a session, not on what the task needs", async () => {
    const idle = await connected(IN_WINDOW);
    idle.b.tabs = [tab("about:blank", { watching: true })];
    await idle.engine.navigated(1, REDIRECTED);
    const allowed = await working({ allowed: ["youtube.com"] });
    await allowed.engine.navigated(1, REDIRECTED);
    expect([...kept(idle), ...kept(allowed)]).toEqual([]);
  });

  it("SIG-04: offline it is kept, counted and sent with the same id later, once", async () => {
    const x = await working({ session: { violations: 1 } });
    x.b.offline = true;
    await x.engine.navigated(1, REDIRECTED);
    expect(x.b.notified).toEqual([
      [
        "off_task:id1",
        "youtube.com is not in the recipe. Left the kitchen 2/3. Once more ends the session.",
      ],
    ]);
    x.b.offline = false;
    x.b.reply = { status: 409, json: { error: "TRY_AGAIN" } };
    await x.engine.outside({ type: "sync" });
    x.say(answer({ now: "2027-01-05T13:31:00.000Z", session: { violations: 2 } }));
    await x.engine.outside({ type: "sync" });
    await x.engine.outside({ type: "sync" });
    expect(x.b.bodies.map((b) => b.body.offTask.map((v) => v.id))).toEqual([
      [],
      ["id1"],
      ["id1"],
      ["id1"],
      [],
    ]);
    expect(x.b.notified).toHaveLength(1);
  });

  it("SIG-04: no more than the server takes, and a refused report does not block the next sync", async () => {
    const x = await working();
    x.b.offline = true;
    const old = Array.from({ length: 30 }, (_, i) => ({
      id: `old${i}`,
      sessionId: "s1",
      domain: "youtube.com",
      at: "2027-01-05T13:21:00.000Z",
      sent: false,
    }));
    x.b.stored = { ...x.stored(), offTask: old };
    await x.engine.navigated(1, REDIRECTED);
    expect(sent(x)).toHaveLength(EXTENSION.OFFTASK_BATCH);
    expect(sent(x).at(-1)?.id).toBe("id1");
    x.b.offline = false;
    x.b.reply = { status: 400, json: { error: "INVALID_BODY" } };
    await x.engine.outside({ type: "sync" });
    expect(kept(x)).toEqual([]);
  });

  it("SIG-05: the visit that voids the session is told as that", async () => {
    const x = await working({ session: { violations: 2 } });
    x.say(
      answer({
        now: "2027-01-05T13:30:00.000Z",
        session: { violations: 3, endedAt: "2027-01-05T13:30:00.000Z" },
      }),
    );
    await x.engine.navigated(1, REDIRECTED);
    expect(x.b.notified.map(([key]) => key)).toEqual(["session_voided:s1"]);
    expect(kept(x)).toEqual([]);
  });

  it("another user gets nothing of it", async () => {
    const x = await working();
    x.b.offline = true;
    await x.engine.navigated(1, REDIRECTED);
    x.b.offline = false;
    await x.engine.outside({ ...CONNECT, userId: DEVICE, deviceId: USER });
    expect(x.b.bodies.at(-1)?.body.offTask).toEqual([]);
  });
});

describe("notices", () => {
  it("SIG-07: each once, by the minute, without the server", async () => {
    const x = await connected("2027-01-05T12:59:00Z");
    x.b.offline = true;
    expect(x.b.notified).toEqual([]);
    for (let i = 0; i < 40; i++) {
      await later(x, 1);
      await x.engine.tick();
    }
    expect(x.b.notified).toEqual([
      ["window_start:2027-01-05:w1", "20:00. The shift is on. Start cooking."],
      ["remind_start:2027-01-05:w1", "15 minutes. The kitchen is cold. A violation in 15 minutes."],
      ["late_start:2027-01-05:w1", "30 minutes and nothing started. Counted as a violation."],
    ]);
  });

  it("SIG-07: a notice that cannot be shown stops nothing", async () => {
    const x = browser(IN_WINDOW);
    x.b.notifyFails = true;
    x.say(answer({ now: "2027-01-05T13:30:00.000Z" }));
    expect(await x.engine.outside(CONNECT)).toEqual({ ok: true });
    expect(x.b.rules).toHaveLength(2);
    expect(x.b.log).toEqual(["notice failed: no"]);
  });

  it("SIG-08, EXIT-04: nothing without an active contract", async () => {
    const x = await connected("2027-01-05T13:01:00Z", { active: false });
    await later(x, 1);
    await x.engine.tick();
    expect(x.b.notified).toEqual([]);
  });
});

describe("uninstall page", () => {
  it("SIG-09: set with the contract, set again after a start, taken away with it", async () => {
    const x = await connected(IN_WINDOW);
    expect(x.b.exits).toEqual([BYE]);
    await later(x, 1);
    await x.engine.tick();
    expect(x.b.exits).toEqual([BYE]);
    await x.engine.start();
    expect(x.b.exits).toEqual([BYE, BYE]);
    x.say(answer({ now: "2027-01-05T13:32:00.000Z", active: false }));
    await x.engine.outside({ type: "sync" });
    expect(x.b.exits.at(-1)).toBeNull();
  });

  it("SIG-09, EXT-01: an update from a version without this token keeps the lock", async () => {
    const x = await connected(IN_WINDOW);
    const { uninstallToken: _, ...connection } = x.stored().connection ?? { uninstallToken: "" };
    const { snapshot, applied } = x.stored();
    x.b.stored = { connection, snapshot, applied };
    x.b.rules = [];
    await x.engine.start();
    expect(x.stored().connection).toMatchObject({ deviceId: DEVICE });
    expect(x.b.rules).toHaveLength(2);
    expect(x.b.exits.at(-1)).toBeNull();
    // So the web app knows that it has to connect again.
    expect(await x.engine.outside({ type: "hello" })).toMatchObject({ canExit: false });
    await x.engine.outside(CONNECT);
    expect(x.b.exits.at(-1)).toBe(BYE);
    expect(await x.engine.outside({ type: "hello" })).toMatchObject({ canExit: true });
  });

  it("SIG-09: taken away when the server does not know the device any more", async () => {
    const x = await connected(IN_WINDOW);
    x.b.reply = { status: 401, json: null };
    await x.engine.outside({ type: "sync" });
    expect(x.b.exits).toEqual([BYE, null]);
  });
});
