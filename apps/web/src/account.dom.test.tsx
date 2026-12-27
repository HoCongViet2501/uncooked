// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browser, button, json, see, settle, text, type } from "./dom-harness";

const DRAFT = "draft:t1:1";
let page: ReturnType<typeof browser>;
let calls: { request: string; body: unknown }[];
let me: () => Response | Promise<Response>;
let remove: () => Response | Promise<Response>;
let syncs: number;

async function api(url: string, init?: RequestInit): Promise<Response> {
  const request = `${init?.method ?? "GET"} ${new URL(url).pathname}`;
  calls.push({ request, body: init?.body ? JSON.parse(String(init.body)) : null });
  if (request === "GET /me") return me();
  if (request === "POST /account/delete") return remove();
  throw new Error(`unexpected ${request}`);
}
const deletions = () => calls.filter((c) => c.request === "POST /account/delete");
const profile = (change: object) =>
  json({
    profile: { displayName: null, timezone: "Asia/Ho_Chi_Minh", ageConfirmed: true, locale: "en" },
    ready: true,
    hasActiveContract: true,
    onboarding: null,
    ...change,
  });

beforeEach(() => {
  calls = [];
  syncs = 0;
  me = () => profile({});
  remove = () => json({ deleted: true });
  page = browser(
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
});
afterEach(() => {
  page.close();
  localStorage.clear();
  document.body.innerHTML = "";
});

async function confirm(phrase: string) {
  await see("Type “delete account” to delete it.");
  type("phrase", phrase);
  await vi.waitFor(() => expect(button("Delete the account").disabled).toBe(false));
  button("Delete the account").click();
}

describe("the account page", () => {
  it.each([
    ["with a contract in force", {}],
    ["before the age is confirmed", { ready: false, hasActiveContract: false }],
    ["without a contract", { hasActiveContract: false }],
  ])("ACC-06: opens %s", async (_name, change) => {
    me = () => profile(change);
    page.open("/account");
    await see("the discipline record too");
    await settle();
    expect(location.pathname).toBe("/account");
  });

  it("ACC-06: opens although the profile cannot be loaded", async () => {
    me = () => json({ error: "PROFILE_NOT_FOUND" }, 404);
    page.open("/account");
    await see("the discipline record too");
    await settle();
    expect(location.pathname).toBe("/account");
  });

  it("ACC-06: leads to the sign-in without a session", async () => {
    page.open("/account", false);
    await vi.waitFor(() => expect(location.pathname).toBe("/login"));
  });

  it("ACC-01: only the phrase opens the button", async () => {
    page.open("/account");
    await see("Type “delete account” to delete it.");
    expect(button("Delete the account").disabled).toBe(true);
    type("phrase", "end contract");
    await settle();
    expect(button("Delete the account").disabled).toBe(true);
    expect(deletions()).toEqual([]);
  });

  it("ACC-03: afterwards the extension hears of it, drafts are gone, and the page says so", async () => {
    localStorage.setItem(DRAFT, "x");
    page.open("/account");
    await confirm("Delete account ");
    await see("The account is deleted.");
    expect(deletions()).toEqual([
      { request: "POST /account/delete", body: { phrase: "Delete account " } },
    ]);
    expect(syncs).toBe(1);
    expect(localStorage.getItem(DRAFT)).toBeNull();
    await settle();
    expect(location.pathname).toBe("/account");
    expect(text()).toContain("The account is deleted.");
  });

  it("ACC-03: a lost answer is not called a failure, and the next try finds it gone", async () => {
    remove = () => Promise.reject(new TypeError("network"));
    page.open("/account");
    await confirm("delete account");
    await see("It is unknown whether the account is gone.");
    expect(syncs).toBe(0);
    remove = () => json({ error: "UNAUTHORIZED" }, 401);
    button("Delete the account").click();
    await see("The account is deleted.");
    expect(syncs).toBe(1);
  });

  it("ACC-03: a session that is over is not a deleted account", async () => {
    remove = () => json({ error: "UNAUTHORIZED" }, 401);
    page.open("/account");
    await confirm("delete account");
    await settle();
    expect(text()).not.toContain("The account is deleted.");
    expect(syncs).toBe(0);
  });
});

describe("the privacy page", () => {
  it.each([true, false])("ACC-05: opens in both languages, signed in: %s", async (signedIn) => {
    me = () => json({ error: "PROFILE_NOT_FOUND" }, 404);
    page.open("/privacy", signedIn);
    await settle();
    await see("Who receives data");
    button("Tiếng Việt").click();
    await see("Ai nhận dữ liệu");
    await settle();
    expect(location.pathname).toBe("/privacy");
  });

  it("shows the contact address of the build, if there is one", async () => {
    page.open("/privacy", false);
    await see("Who receives data");
    expect(text()).not.toContain("Contact");
    page.close();
    page = browser(api, {}, undefined, { contactEmail: "privacy@example.com" });
    page.open("/privacy", false);
    await see("privacy@example.com");
  });
});
