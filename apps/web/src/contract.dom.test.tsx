// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browser, button, json, see, settle, text, type } from "./dom-harness";

const TZ = "Asia/Ho_Chi_Minh";
const NOW = "2026-12-07T13:10:00.000Z";
const LATER = "2026-12-10T13:10:00.000Z";
const TERMS = {
  schedule: [{ id: "w1", weekday: 1, start: "20:00", end: "22:00" }],
  tasksPerHour: 1,
  deadline: "2027-03-31",
  budgetMin: 60,
  blockMode: "blacklist",
  blacklist: ["youtube.com"],
  whitelist: [] as string[],
};
const CHECK = { verdict: "reject", committedHours: 30, minHours: 40, maxHours: 60 };
const VIEW = {
  now: NOW,
  tz: TZ,
  version: "v1",
  goal: { statement: "Pass the interview", metric: "m", target: "t" },
  inForce: TERMS,
  edited: TERMS,
  pending: [] as object[],
  check: null as object | null,
  blockedStudyDomains: [] as string[],
  protectedBlocks: [] as object[],
  restDays: [] as object[],
  sickDay: null as string | null,
  lockdown: null as object | null,
  nextZone: null as object | null,
};
const RELAX = {
  group: "blocking",
  kind: "relax",
  ops: [{ op: "removeDomain", list: "blacklist", domain: "youtube.com" }],
  effectiveAt: LATER,
};
// The preview is asked for a minute after the page was loaded.
const TIGHTEN = {
  group: "blocking",
  kind: "tighten",
  ops: [{ op: "addDomain", list: "blacklist", domain: "reddit.com" }],
  effectiveAt: "2026-12-07T13:11:00.000Z",
};

let page: ReturnType<typeof browser>;
let contract: typeof VIEW | null;
let after: Partial<typeof VIEW>;
let refuse: string | null;
let profileZone: string;
let calls: { request: string; body: unknown }[];
let syncs: number;

async function api(url: string, init?: RequestInit): Promise<Response> {
  const method = init?.method ?? "GET";
  const path = new URL(url).pathname;
  if (path === "/me")
    return json({
      profile: { displayName: null, timezone: profileZone, ageConfirmed: true, locale: "en" },
      ready: true,
      hasActiveContract: true,
      onboarding: null,
    });
  if (!path.startsWith("/contract")) return json({ board: null });
  if (method === "GET") return json({ contract });
  calls.push({
    request: `${method} ${path}`,
    body: init?.body ? JSON.parse(String(init.body)) : null,
  });
  if (refuse !== null) return json({ error: refuse }, 409);
  if (path.endsWith("/preview"))
    return json({
      now: "2026-12-07T13:11:00.000Z",
      preview: "p1",
      changes: [TIGHTEN, RELAX],
      check: CHECK,
      blockedStudyDomains: ["leetcode.com"],
    });
  if (path === "/contract/timezone") profileZone = JSON.parse(String(init?.body)).timezone;
  contract = { ...VIEW, ...contract, ...after };
  return json({ contract });
}

const newPage = () =>
  browser(
    api,
    {},
    {
      hello: async () => null,
      connect: async () => false,
      sync: async () => {
        syncs += 1;
        return true;
      },
      installable: () => false,
    },
  );

beforeEach(() => {
  contract = { ...VIEW };
  after = {};
  refuse = null;
  profileZone = TZ;
  calls = [];
  syncs = 0;
  localStorage.clear();
  page = newPage();
});
afterEach(() => {
  page.close();
  vi.restoreAllMocks();
});

describe("/app/contract", () => {
  it("TERM-01: shows what holds, and a pending change that can be cancelled", async () => {
    contract = { ...VIEW, pending: [{ ...RELAX, id: "c1", cancellable: true }] };
    page.open("/app/contract");
    await see("Pass the interview");
    expect(text()).toContain("Mon 20:00–22:00");
    expect(text()).toContain("Unblock youtube.com");
    expect(text()).toMatch(/In force 12\/10\/26, 8:10\s?PM/);
    after = { pending: [] };
    button("Cancel the change").click();
    await see("Nothing is waiting.");
    expect(calls).toEqual([{ request: "DELETE /contract/changes/c1", body: null }]);
    expect(syncs).toBe(1);
  });

  it("TERM-03: an edit is previewed first; another edit asks for another preview", async () => {
    page.open("/app/contract");
    await see("Edit");
    type("blacklist", "reddit.com");
    await settle();
    expect(document.body.textContent).not.toContain("Send the changes");
    button("Preview").click();
    await see("Sending records exactly these lines");
    expect(text()).toContain("In force at onceBlock reddit.com");
    expect(text()).toContain("The goal still needs 40–60 hours.");
    expect(text()).toContain("Not enough hours.");
    expect(text()).toContain("leetcode.com");
    type("blacklist", "reddit.com\nx.com");
    await vi.waitFor(() => expect(text()).not.toContain("Sending records"));
    button("Preview").click();
    await see("Sending records");
    after = { edited: { ...TERMS, blacklist: ["reddit.com", "x.com"] }, version: "v2" };
    button("Send the changes").click();
    await see("Recorded.");
    const sent = { version: "v1", terms: { ...TERMS, blacklist: ["reddit.com", "x.com"] } };
    expect(calls.at(-1)).toEqual({
      request: "POST /contract/changes",
      body: { ...sent, preview: "p1" },
    });
    expect(calls.at(-2)?.body).toEqual(sent);
    expect(syncs).toBe(1);
    expect(button("Preview")).toBeDefined();
  });

  it("TERM-02: changed elsewhere: the new version is shown with the reason", async () => {
    page.open("/app/contract");
    await see("Edit");
    refuse = "CONTRACT_CHANGED";
    contract = { ...VIEW, version: "v2", edited: { ...TERMS, blacklist: ["tiktok.com"] } };
    button("Preview").click();
    await see("The contract changed elsewhere.");
    await vi.waitFor(() =>
      expect((document.getElementById("blacklist") as HTMLTextAreaElement).value).toBe(
        "tiktok.com",
      ),
    );
    expect(text()).toContain("The contract changed elsewhere.");
  });

  it("TERM-03: a refused preview is over: it has to be read again", async () => {
    page.open("/app/contract");
    await see("Edit");
    type("blacklist", "reddit.com");
    await settle();
    button("Preview").click();
    await see("Sending records");
    refuse = "PREVIEW_STALE";
    button("Send the changes").click();
    await see("The preview is out of date.");
    expect(text()).not.toContain("Sending records");
    expect((document.getElementById("blacklist") as HTMLTextAreaElement).value).toBe("reddit.com");
    expect(button("Preview").disabled).toBe(false);
  });

  it("cancelling a pending change keeps what is being edited", async () => {
    const edited = { ...TERMS, budgetMin: 90 };
    contract = { ...VIEW, edited, pending: [{ ...RELAX, id: "c1", cancellable: true }] };
    page.open("/app/contract");
    await see("Edit");
    type("blacklist", "reddit.com");
    await settle();
    after = { pending: [], edited: TERMS };
    button("Cancel the change").click();
    await see("Nothing is waiting.");
    expect((document.getElementById("blacklist") as HTMLTextAreaElement).value).toBe("reddit.com");
    expect((document.getElementById("budget") as HTMLInputElement).value).toBe("60");
  });

  it("TERM-01: says that there is no contract", async () => {
    contract = null;
    page.open("/app/contract");
    await see("No contract is in force.");
  });
});

describe("/app/time-off", () => {
  it("TERM-08: a sick day asks once more, and says why when there is none left", async () => {
    page.open("/app/time-off");
    await see("Sick today");
    button("Take today as a sick day").click();
    await see("Yes, sick today");
    expect(calls).toEqual([]);
    after = { sickDay: "ALREADY_REQUESTED" };
    button("Yes, sick today").click();
    await see("That day is a day off already.");
    expect(calls).toEqual([{ request: "POST /contract/sick-day", body: null }]);
    expect(syncs).toBe(1);
  });

  it("LOCK-05: warns that nothing stays open before the lock, which asks once more", async () => {
    page.open("/app/time-off");
    await see("The allowlist is empty.");
    button("Lock").click();
    await see("Lock for 1 hours, no way back");
    expect(calls).toEqual([]);
    expect(document.activeElement?.textContent).toBe("Lock for 1 hours, no way back");
    after = { lockdown: { kind: "voluntary", endsAt: "2026-12-07T14:10:00.000Z" } };
    button("Lock for 1 hours, no way back").click();
    await see("Locked until");
    expect(calls).toEqual([{ request: "POST /contract/lockdowns", body: { hours: 1 } }]);
    expect(text()).not.toContain("no way back");
  });

  it("LOCK-04: under a lockdown for debt one may still lock oneself in", async () => {
    contract = { ...VIEW, lockdown: { kind: "bankrupt", endsAt: LATER } };
    page.open("/app/time-off");
    await see("Kitchen closed for debt until");
    expect(button("Lock")).toBeDefined();
  });

  it("REST-08: a rest day that can still be cancelled", async () => {
    const rest = { id: "r1", date: "2026-12-20", kind: "planned", cancellable: true };
    contract = { ...VIEW, restDays: [rest, { ...rest, id: "r2", cancellable: false }] };
    page.open("/app/time-off");
    await see("Sunday, 12/20/2026");
    after = { restDays: [] };
    button("Cancel").click();
    await see("None requested.");
    expect(calls).toEqual([{ request: "DELETE /contract/rest-days/r1", body: null }]);
  });
});

describe("TZ-03: another time on this device", () => {
  const QUESTION = "This device is on";
  const elsewhere = () => {
    profileZone = "Pacific/Kiritimati";
  };

  it("nothing is asked while both show the same time", async () => {
    page.open("/app/contract");
    await see("Pass the interview");
    expect(text()).not.toContain(QUESTION);
  });

  it("changes it only when the user says so", async () => {
    elsewhere();
    const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
    page.open("/app/contract");
    await see(QUESTION);
    expect(calls).toEqual([]);
    button(`Change to ${device}`).click();
    await vi.waitFor(() => expect(text()).not.toContain(QUESTION));
    expect(calls).toEqual([{ request: "POST /contract/timezone", body: { timezone: device } }]);
  });

  it("keeps quiet once the user said to keep it", async () => {
    elsewhere();
    page.open("/app/contract");
    await see(QUESTION);
    button("Keep it").click();
    await vi.waitFor(() => expect(text()).not.toContain(QUESTION));
    page.close();
    page = newPage();
    page.open("/app/time-off");
    await see("Sick today");
    expect(text()).not.toContain(QUESTION);
  });
});
