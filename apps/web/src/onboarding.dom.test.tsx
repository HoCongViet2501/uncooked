// @vitest-environment jsdom
import { commitmentSentence } from "@repo/voice";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browser, button, json, see, settle, text, type } from "./dom-harness";

/** The real router, guard and pages against a small fake API: what string rendering cannot show. */
const SENTENCE = commitmentSentence("en");
const goal = {
  statement: "Pass calculus",
  metric: "score",
  target: "8/10",
  deadline: "2027-01-31",
  assumptions: [],
};
const list = { blockMode: "blacklist", presets: ["video"], custom: [], whitelist: [] };

let server: {
  step: string;
  active: boolean;
  target: string;
  schedule: Record<string, unknown>;
  blockingDown: boolean;
};
let page: ReturnType<typeof browser>;

async function api(url: string, init?: RequestInit): Promise<Response> {
  await new Promise((r) => setTimeout(r, 1));
  const { step, active, target, schedule } = server;
  const request = `${init?.method ?? "GET"} ${new URL(url).pathname}`;
  if (request === "GET /me")
    return json({
      profile: {
        displayName: null,
        timezone: "Asia/Ho_Chi_Minh",
        ageConfirmed: true,
        locale: "en",
      },
      ready: true,
      hasActiveContract: active,
      onboarding: active
        ? null
        : { contractId: "c1", playbookSlug: "student-exam", step, goal, goalConfirmed: true },
    });
  if (request === "GET /me/state")
    return json({
      board: {
        now: "2027-01-03T05:00:00.000Z",
        date: "2027-01-04",
        tz: "Asia/Ho_Chi_Minh",
        startsAt: "2027-01-03T17:00:00.000Z",
        windows: [],
        quota: 2,
        done: 0,
        debts: 0,
        threshold: 6,
        streak: { current: 0, best: 0 },
        phase: "not_started",
        next: null,
        inSession: null,
        tasks: [],
      },
    });
  if (active) return json({ error: "CONTRACT_ACTIVE" }, 409);
  switch (request) {
    case "GET /onboarding/sign":
      return json({
        goal: { ...goal, target },
        level: "beginner",
        phases: ["Limits"],
        timezone: "Asia/Ho_Chi_Minh",
        firstDay: "2027-01-04",
        windows: [{ weekday: 1, start: "20:00", end: "22:00" }],
        protectedBlocks: [],
        tasksPerWeek: 2,
        verdict: "ok",
        budgetMin: 60,
        blocklist: list,
        blockedStudyDomains: [],
        sentence: SENTENCE,
        version: target,
      });
    case "POST /onboarding/sign":
      server.active = true;
      return json({ contractId: "c1" });
    case "GET /onboarding/blocking":
      return server.blockingDown
        ? json({ error: "SCHEDULE_REQUIRED" }, 409)
        : json({
            step,
            saved: true,
            ...list,
            blockedStudyDomains: [],
            extension: step === "sign" ? "ready" : "EXTENSION_REQUIRED",
          });
    case "PUT /onboarding/schedule": {
      const body = JSON.parse(String(init?.body));
      const byTime = (a: { weekday: number; start: string }, b: typeof a) =>
        a.weekday - b.weekday || a.start.localeCompare(b.start);
      Object.assign(schedule, {
        windows: body.windows.sort(byTime),
        protectedBlocks: body.protectedBlocks.sort(byTime),
        estimate: { minHours: 5, maxHours: 9, why: "w" },
        assessment: {
          verdict: "ok",
          reason: null,
          committedHours: 9,
          shortHours: 0,
          feasibleDeadline: null,
        },
      });
      return json(schedule);
    }
    case "GET /onboarding/schedule":
      return json(schedule);
  }
  return json({}, 404);
}

beforeEach(() => {
  server = {
    step: "sign",
    active: false,
    target: "8/10",
    blockingDown: false,
    schedule: {
      step: "schedule",
      timezone: "Asia/Ho_Chi_Minh",
      tasksPerHour: 1,
      deadline: "2027-01-31",
      windows: [],
      protectedBlocks: [],
      estimate: null,
      assessment: null,
    },
  };
  page = browser(api);
});
afterEach(() => page.close());

describe("onboarding in a browser", () => {
  it("ONB-17: signing ends at the app, which knows about the contract", async () => {
    page.open("/onboarding/sign");
    await see(SENTENCE);
    type("sentence", SENTENCE);
    await vi.waitFor(() => expect(button("Sign").disabled).toBe(false));
    button("Sign").click();
    await see("first shift starts");
    await settle();
    expect(location.pathname).toBe("/app");
    expect(page.navigations.length).toBeLessThan(5);
  });

  it("ONB-17: another open onboarding tab also ends at the app after signing", async () => {
    page.open("/onboarding/blocking");
    await see("Blocklist");
    server.active = true;
    await page.queries.invalidateQueries({ queryKey: ["me"] });
    await settle();
    expect(location.pathname).toBe("/app");
    expect(page.navigations.length).toBeLessThan(5);
  });

  it("ONB-17: says so when the terms change under the reader, who types again", async () => {
    page.open("/onboarding/sign");
    await see(SENTENCE);
    type("sentence", SENTENCE);
    server.target = "9/10";
    await page.queries.invalidateQueries();
    await see("9/10");
    expect(text()).toContain("The contract just changed");
    expect((document.getElementById("sentence") as HTMLTextAreaElement).value).toBe("");
  });

  it("ONB-17: explains why a wrong sentence cannot be sent", async () => {
    page.open("/onboarding/sign");
    await see(SENTENCE);
    expect(text()).not.toContain("does not match");
    type("sentence", "I sign");
    await see("does not match");
    expect(button("Sign").disabled).toBe(true);
  });

  it("ONB-16: checking connects the extension first, then asks the server", async () => {
    const connected: string[] = [];
    page.close();
    page = browser(
      async (url, init) => {
        if (!url.endsWith("/me/devices")) return api(url, init);
        return json({ deviceId: "d", token: "t".repeat(43), uninstallToken: "b".repeat(43) });
      },
      {},
      {
        hello: async () => ({ userId: null, deviceId: null, incognitoAllowed: true }),
        connect: async ({ userId, token }) => {
          connected.push(userId, token);
          server.step = "sign";
          return true;
        },
        sync: async () => true,
        installable: () => true,
      },
    );
    server.step = "blocking";
    page.open("/onboarding/blocking");
    await see("No extension found");
    expect(connected).toEqual([]);
    button("Check again").click();
    await see("The extension runs");
    expect(connected).toEqual(["u", "t".repeat(43)]);
  });

  it("ONB-16: the guide links to the store when the build knows its page", async () => {
    page.close();
    const extensionUrl = "https://chromewebstore.google.com/detail/x";
    page = browser(api, {}, undefined, { extensionUrl });
    server.step = "blocking";
    page.open("/onboarding/blocking");
    await see("No extension found");
    expect(document.querySelector(`a[href="${extensionUrl}"]`)).not.toBeNull();
  });

  it("ONB-16: checking the extension follows a draft that went back a step", async () => {
    server.step = "blocking";
    page.open("/onboarding/blocking");
    await see("Check again");
    server.step = "schedule";
    server.blockingDown = true;
    button("Check again").click();
    await vi.waitFor(() => expect(location.pathname).toBe("/onboarding/schedule"));
  });

  it("ONB-12: the verdict shows after the first save with an extra row", async () => {
    server.step = "schedule";
    page.open("/onboarding/schedule");
    await see("Save and check");
    const check = (fieldset: number) =>
      document.querySelectorAll("fieldset")[fieldset]?.querySelector("input")?.click();
    check(0);
    button("Add a range").click();
    await vi.waitFor(() => expect(document.querySelectorAll("fieldset")).toHaveLength(3));
    check(2);
    await vi.waitFor(() => expect(button("Save and check").disabled).toBe(false));
    button("Save and check").click();
    await see("Enough hours.");
    expect(button("Saved").disabled).toBe(true);
  });
});
