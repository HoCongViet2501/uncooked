// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browser, button, json, see, settle, text, type } from "./dom-harness";

const SENTENCE = "I sign to reach 8/10 before 2027-01-31.";
const USER = "u";
const BASE = {
  now: "2027-01-05T13:00:00.000Z",
  tz: "Asia/Ho_Chi_Minh",
  sentence: SENTENCE,
  blocked: null as string | null,
  left: 2,
  pending: null as { id: string; eligibleAt: string; confirmBy: string } | null,
  openUntil: null as string | null,
};
const PENDING = {
  id: "44444444-4444-4444-8444-444444444444",
  eligibleAt: "2027-01-05T13:30:00.000Z",
  confirmBy: "2027-01-05T13:40:00.000Z",
};

let page: ReturnType<typeof browser>;
let unlock: typeof BASE | null;
let refuse: string | null;
let down: boolean;
let calls: { request: string; body: unknown }[];
let messages: string[];
let installable: boolean;
let hello: { userId: string | null; deviceId: string | null; incognitoAllowed: boolean } | null;

async function api(url: string, init?: RequestInit): Promise<Response> {
  const request = `${init?.method ?? "GET"} ${new URL(url).pathname}`;
  calls.push({ request, body: init?.body ? JSON.parse(String(init.body)) : null });
  if (refuse !== null && init?.method === "POST") return json({ error: refuse }, 409);
  switch (request) {
    case "GET /me":
      return json({
        profile: {
          displayName: null,
          // Already the next zone (TERM-10): the page must not use it.
          timezone: "America/New_York",
          ageConfirmed: true,
          locale: "en",
        },
        ready: true,
        hasActiveContract: true,
        onboarding: null,
      });
    case "GET /unlock/emergency":
      if (down) return json({ error: "NOPE" }, 400);
      return json({ unlock });
    case "POST /unlock/emergency":
      unlock = { ...BASE, blocked: "REQUEST_PENDING", pending: PENDING };
      return json({ unlock });
    case "POST /unlock/emergency/confirm":
      unlock = { ...BASE, left: 1, openUntil: "2027-01-05T13:15:00.000Z" };
      return json({ unlock });
    case "POST /me/devices":
      return json({ deviceId: PENDING.id, token: "t".repeat(43), uninstallToken: "b".repeat(43) });
  }
  return json({ board: null });
}

beforeEach(() => {
  unlock = { ...BASE };
  refuse = null;
  down = false;
  calls = [];
  messages = [];
  installable = false;
  hello = { userId: USER, deviceId: PENDING.id, incognitoAllowed: true };
  page = browser(
    api,
    {},
    {
      hello: async () => hello,
      connect: async ({ userId }) => {
        messages.push(`connect ${userId}`);
        return true;
      },
      sync: async () => {
        messages.push("sync");
        return true;
      },
      installable: () => installable,
    },
  );
});
afterEach(() => {
  page.close();
  vi.restoreAllMocks();
});

describe("emergency unlock", () => {
  it("EMG-11: says what it costs before it is requested, then when it can be confirmed", async () => {
    page.open("/app/unlock");
    await see("Wait 30 minutes");
    expect(text()).toContain("opens for 15 minutes");
    expect(text()).toContain("Left in 7 days: 2 of 2.");
    button("Request an unlock").click();
    await see("Can be confirmed in 30:00. Only from 20:30 until 20:40.");
    expect(document.getElementById("sentence")).toBeNull();
    expect(text()).not.toContain("Request an unlock");
  });

  it("EMG-11: a refused request says why and offers no button", async () => {
    unlock = { ...BASE, blocked: "LIMIT_REACHED", left: 0 };
    page.open("/app/unlock");
    await see("used up");
    expect(text()).not.toContain("Request an unlock");
  });

  it("EMG-01: the sentence opens it, and the extension hears of it at once", async () => {
    unlock = { ...BASE, now: "2027-01-05T13:31:00.000Z", pending: PENDING };
    page.open("/app/unlock");
    await see("Time left to confirm: 9:00.");
    await vi.waitFor(() => expect(messages).toEqual(["sync"]));
    expect(button("Unlock").disabled).toBe(true);
    type("sentence", "I sign");
    await see("does not match");
    expect(button("Unlock").disabled).toBe(true);
    type("sentence", SENTENCE);
    await vi.waitFor(() => expect(button("Unlock").disabled).toBe(false));
    button("Unlock").click();
    await see("Locks again at 20:15, in 15:00.");
    expect(calls.at(-1)).toEqual({
      request: "POST /unlock/emergency/confirm",
      body: { id: PENDING.id, sentence: SENTENCE },
    });
    expect(messages).toEqual(["sync", "sync"]);
  });

  it("EMG-11: the sentence appears by itself when the wait is over", async () => {
    unlock = { ...BASE, now: "2027-01-05T13:29:59.000Z", pending: PENDING };
    page.open("/app/unlock");
    await see("Can be confirmed in 0:01.");
    unlock = { ...unlock, now: PENDING.eligibleAt };
    await see("Time left to confirm: 10:00.", 4000);
  });

  it("keeps asking when the wait is over and the server does not answer", async () => {
    unlock = { ...BASE, now: "2027-01-05T13:29:59.000Z", pending: PENDING };
    page.open("/app/unlock");
    await see("Can be confirmed in 0:01.");
    down = true;
    await see("Something went wrong", 4000);
    down = false;
    unlock = { ...unlock, now: PENDING.eligibleAt };
    await see("Time left to confirm", 7000);
    expect(text()).not.toContain("Something went wrong");
  }, 15_000);

  it("explains a refusal of the server and reads the state again", async () => {
    unlock = { ...BASE, now: "2027-01-05T13:31:00.000Z", pending: PENDING };
    page.open("/app/unlock");
    await see("Time left");
    type("sentence", SENTENCE);
    await vi.waitFor(() => expect(button("Unlock").disabled).toBe(false));
    refuse = "REQUEST_EXPIRED";
    unlock = { ...BASE };
    button("Unlock").click();
    await see("Too late to confirm");
    await see("Request an unlock");
  });
});

describe("the extension under the app", () => {
  it("EXT-01: connects by itself when it is not connected to this user", async () => {
    hello = { userId: null, deviceId: null, incognitoAllowed: true };
    page.open("/app/unlock");
    await vi.waitFor(() => expect(messages).toEqual([`connect ${USER}`]));
    expect(calls.find((c) => c.request === "POST /me/devices")?.body).toEqual({ deviceId: null });
  });

  const MISSING = "This browser has no extension";
  const NO_INCOGNITO = "may not run in incognito windows";

  it("SIG-10: says on every page that the extension is missing, until it is there", async () => {
    installable = true;
    hello = null;
    page.open("/app/unlock");
    await see(MISSING);
    hello = { userId: null, deviceId: null, incognitoAllowed: true };
    window.dispatchEvent(new Event("focus"));
    await vi.waitFor(() => expect(text()).not.toContain(MISSING));
    expect(messages).toEqual([`connect ${USER}`]);
    // Once all is well, coming back to the page asks for nothing.
    window.dispatchEvent(new Event("focus"));
    await settle();
    expect(messages).toHaveLength(1);
  });

  it("SIG-10: says that incognito windows are open", async () => {
    installable = true;
    hello = { userId: USER, deviceId: "d", incognitoAllowed: false };
    page.open("/app/unlock");
    await see(NO_INCOGNITO);
    expect(text()).not.toContain(MISSING);
    // Coming back asks the extension only: every sync is a request to the server.
    const before = messages.length;
    window.dispatchEvent(new Event("focus"));
    await settle();
    expect(messages).toHaveLength(before);
    hello = { ...hello, incognitoAllowed: true };
    window.dispatchEvent(new Event("focus"));
    await vi.waitFor(() => expect(text()).not.toContain(NO_INCOGNITO));
    expect(messages).toHaveLength(before);
  });

  it("SIG-10: not on a phone, where nobody can install it", async () => {
    hello = null;
    page.open("/app/unlock");
    await see("Wait 30 minutes");
    await settle();
    expect(text()).not.toContain(MISSING);
  });

  it("the app works without an extension", async () => {
    hello = null;
    page.open("/app/unlock");
    await see("Wait 30 minutes");
    expect(messages).toEqual([]);
  });
});
