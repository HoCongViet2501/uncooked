// @vitest-environment jsdom
import { commitmentSentence } from "@repo/voice";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Services, ServicesProvider } from "./app/services";
import { AuthProvider } from "./auth/AuthProvider";
import { I18nProvider } from "./i18n/I18nProvider";
import { createApiClient } from "./lib/api";
import { routeTree } from "./routeTree.gen";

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
let navigations: string[];
let root: Root;
let queries: QueryClient;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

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

async function open(path: string) {
  history.replaceState(null, "", path);
  const router = createRouter({ routeTree });
  router.subscribe("onBeforeNavigate", (e) => {
    navigations.push(e.toLocation.pathname);
    // A redirect loop would otherwise run until the process is out of memory.
    if (navigations.length > 30) root.unmount();
  });
  const session = { user: { id: "u" }, access_token: "t" };
  const supabase = {
    auth: {
      getSession: async () => ({ data: { session } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signOut: async () => {},
    },
  };
  const services = {
    config: {},
    supabase,
    api: createApiClient("http://api", async () => "t", api as typeof fetch),
  } as unknown as Services;
  root.render(
    <StrictMode>
      <ServicesProvider value={services}>
        <QueryClientProvider client={queries}>
          <I18nProvider initialLocale="en">
            <AuthProvider>
              <RouterProvider router={router} />
            </AuthProvider>
          </I18nProvider>
        </QueryClientProvider>
      </ServicesProvider>
    </StrictMode>,
  );
}

const text = () => document.body.textContent ?? "";
const see = (part: string) => vi.waitFor(() => expect(text()).toContain(part), { timeout: 2000 });
const button = (name: string) => {
  const found = [...document.querySelectorAll("button")].find((b) => b.textContent === name);
  if (found === undefined) throw new Error(`no button ${name} in: ${text()}`);
  return found;
};
function type(id: string, value: string) {
  const field = document.getElementById(id) as HTMLTextAreaElement;
  const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  setValue?.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}
const settle = () => new Promise((r) => setTimeout(r, 200));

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
  navigations = [];
  queries = new QueryClient();
  window.scrollTo = () => {};
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot(document.getElementById("root") as HTMLElement);
});
afterEach(() => root.unmount());

describe("onboarding in a browser", () => {
  it("ONB-17: signing ends at the app, which knows about the contract", async () => {
    await open("/onboarding/sign");
    await see(SENTENCE);
    type("sentence", SENTENCE);
    await vi.waitFor(() => expect(button("Sign").disabled).toBe(false));
    button("Sign").click();
    await see("contract is active");
    await settle();
    expect(location.pathname).toBe("/app");
    expect(navigations.length).toBeLessThan(5);
  });

  it("ONB-17: another open onboarding tab also ends at the app after signing", async () => {
    await open("/onboarding/blocking");
    await see("Blocklist");
    server.active = true;
    await queries.invalidateQueries({ queryKey: ["me"] });
    await settle();
    expect(location.pathname).toBe("/app");
    expect(navigations.length).toBeLessThan(5);
  });

  it("ONB-17: says so when the terms change under the reader, who types again", async () => {
    await open("/onboarding/sign");
    await see(SENTENCE);
    type("sentence", SENTENCE);
    server.target = "9/10";
    await queries.invalidateQueries();
    await see("9/10");
    expect(text()).toContain("The contract just changed");
    expect((document.getElementById("sentence") as HTMLTextAreaElement).value).toBe("");
  });

  it("ONB-17: explains why a wrong sentence cannot be sent", async () => {
    await open("/onboarding/sign");
    await see(SENTENCE);
    expect(text()).not.toContain("does not match");
    type("sentence", "I sign");
    await see("does not match");
    expect(button("Sign").disabled).toBe(true);
  });

  it("ONB-16: checking the extension follows a draft that went back a step", async () => {
    server.step = "blocking";
    await open("/onboarding/blocking");
    await see("Check again");
    server.step = "schedule";
    server.blockingDown = true;
    button("Check again").click();
    await vi.waitFor(() => expect(location.pathname).toBe("/onboarding/schedule"));
  });

  it("ONB-12: the verdict shows after the first save with an extra row", async () => {
    server.step = "schedule";
    await open("/onboarding/schedule");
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
