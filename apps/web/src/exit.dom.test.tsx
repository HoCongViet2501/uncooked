// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browser, button, json, see, settle, text, type } from "./dom-harness";

const FACTS = { days: 30, minutes: 70, passed: 9, debts: 2, streak: 6 };
const NUMBERS = "30 days: 1 hour at the stove, 9 orders cooked, 2 owed.";
const TOKEN = "b".repeat(43);

let page: ReturnType<typeof browser>;
let active: boolean;
let signedIn: boolean;
let calls: { request: string; body: unknown; auth: string | null }[];
let answers: Record<string, () => Response | Promise<Response>>;
let syncs: number;

async function api(url: string, init?: RequestInit): Promise<Response> {
  const request = `${init?.method ?? "GET"} ${new URL(url).pathname}`;
  calls.push({
    request,
    body: init?.body ? JSON.parse(String(init.body)) : null,
    auth: new Headers(init?.headers).get("Authorization"),
  });
  const answer = answers[request];
  if (answer !== undefined) return answer();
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
      onboarding: null,
    });
  if (request === "GET /me/record")
    return json({
      record: {
        tz: "Asia/Ho_Chi_Minh",
        streak: { current: 0, best: 0 },
        threshold: null,
        debts: [],
        ledger: [],
        discipline: [{ kind: "abandoned", at: "2026-12-07T13:00:00.000Z" }],
      },
    });
  return json({ board: null });
}
const sent = (request: string) => calls.filter((c) => c.request === request);

beforeEach(() => {
  active = true;
  signedIn = true;
  calls = [];
  syncs = 0;
  answers = {
    "GET /contract/exit": () => json({ facts: FACTS }),
    "POST /contract/terminate": () => {
      active = false;
      return json({ facts: FACTS });
    },
    "POST /exit": () => json({ result: "ended", facts: FACTS }),
  };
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
afterEach(() => page.close());

describe("ending the contract", () => {
  it("OUT-01, OUT-02: shows the numbers and what it costs; the button needs the phrase", async () => {
    page.open("/app/end");
    await see(NUMBERS);
    expect(text()).toContain("ends the contract and wipes a streak of 6 days");
    expect(button("End the contract").disabled).toBe(true);
    type("phrase", "end");
    await settle();
    expect(button("End the contract").disabled).toBe(true);
    type("phrase", "End contract ");
    await vi.waitFor(() => expect(button("End the contract").disabled).toBe(false));
    expect(sent("POST /contract/terminate")).toEqual([]);
  });

  it("EXIT-01, OUT-06: then the locks go at once and the record is there, with a way to sign again", async () => {
    page.open("/app/end");
    await see(NUMBERS);
    type("phrase", "end contract");
    await vi.waitFor(() => expect(button("End the contract").disabled).toBe(false));
    button("End the contract").click();
    await see("Contract abandoned");
    expect(sent("POST /contract/terminate").map((c) => c.body)).toEqual([
      { phrase: "end contract" },
    ]);
    expect(syncs).toBeGreaterThan(0);
    expect(location.pathname).toBe("/app/record");
    await vi.waitFor(() => expect(text()).toContain("Sign a new contract"));
    expect(text()).not.toContain("Time off and locks");
    expect(page.navigations).not.toContain("/onboarding");
  });

  it("OUT-03: a refusal is explained and nothing else changes", async () => {
    answers["POST /contract/terminate"] = () => json({ error: "TRY_AGAIN" }, 503);
    page.open("/app/end");
    await see(NUMBERS);
    type("phrase", "end contract");
    await vi.waitFor(() => expect(button("End the contract").disabled).toBe(false));
    button("End the contract").click();
    await see("Not ended. Try again.");
    expect(location.pathname).toBe("/app/end");
  });

  it("OUT-03: a lost answer is not called a failure, and trying again finds the contract over", async () => {
    let lost = true;
    answers["POST /contract/terminate"] = () => {
      active = false;
      if (!lost) return json({ error: "NO_CONTRACT" }, 409);
      lost = false;
      throw new TypeError("Failed to fetch");
    };
    page.open("/app/end");
    await see(NUMBERS);
    type("phrase", "end contract");
    await vi.waitFor(() => expect(button("End the contract").disabled).toBe(false));
    button("End the contract").click();
    await see("No answer. It is unknown whether the contract is over.");
    expect(text()).not.toContain("Not ended");
    button("End the contract").click();
    await vi.waitFor(() => expect(location.pathname).toBe("/app/record"));
    expect(syncs).toBeGreaterThan(0);
    await see("Sign a new contract");
  });

  it("OUT-02: the phrase of any language works", async () => {
    page.open("/app/end");
    await see(NUMBERS);
    type("phrase", "kết thúc");
    await vi.waitFor(() => expect(button("End the contract").disabled).toBe(false));
  });

  it("the contract page leads there", async () => {
    answers["GET /contract"] = () => json({ contract: null });
    page.open("/app/contract");
    await see("End the contract");
  });
});

describe("without a contract", () => {
  it("OUT-06: the record opens, everything else leads to signing", async () => {
    active = false;
    let hellos = 0;
    page.close();
    page = browser(
      api,
      {},
      {
        hello: async () => {
          hellos += 1;
          return null;
        },
        connect: async () => false,
        sync: async () => true,
        installable: () => true,
      },
    );
    page.open("/app/record");
    await see("Contract abandoned");
    expect(text()).toContain("Sign a new contract");
    await settle();
    expect(text()).not.toContain("extension");
    expect(hellos).toBe(0);
    page.close();
    page = browser(api);
    page.open("/app/contract");
    await vi.waitFor(() => expect(location.pathname).toBe("/onboarding"));
    await vi.waitFor(() =>
      expect([...document.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toContain(
        "/app/record",
      ),
    );
  });
});

describe("the page that opens when the extension is removed", () => {
  it("EXIT-02, OUT-05: sends the token once, without a session, and takes it out of the address", async () => {
    page.open(`/exit#t=${TOKEN}`);
    await see(NUMBERS);
    expect(text()).toContain("the contract is over, a streak of 6 days is wiped");
    expect(sent("POST /exit")).toEqual([
      { request: "POST /exit", body: { token: TOKEN }, auth: null },
    ]);
    await vi.waitFor(() => expect(location.hash).toBe(""));
    expect(location.pathname).toBe("/exit");
    expect(text()).toContain(NUMBERS);
    // Whoever is signed in goes on without the contract.
    await vi.waitFor(() => expect(sent("GET /me")).toHaveLength(2));
    window.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("offline"));
    window.dispatchEvent(new Event("online"));
    await settle();
    expect(sent("POST /exit")).toHaveLength(1);
  });

  it("OUT-05: works for somebody who is signed out", async () => {
    signedIn = false;
    page.open(`/exit#t=${TOKEN}`, signedIn);
    await see(NUMBERS);
  });

  it("EXIT-02: another browser keeps the contract, and the page says so", async () => {
    answers["POST /exit"] = () => json({ result: "kept", otherSeenAt: "2026-12-07T12:30:00.000Z" });
    page.open(`/exit#t=${TOKEN}`);
    await see("The contract goes on: another browser reported at 12/7/26, 7:30");
    expect(text()).not.toContain("at the stove");
  });

  it("EXIT-05: neutral for a used token, no token and rubbish, which is not even sent", async () => {
    answers["POST /exit"] = () => json({ result: "none" });
    page.open(`/exit#t=${TOKEN}`);
    await see("Nothing to end here.");
    for (const hash of ["", "#t=", "#t=<script>", `#t=${TOKEN}x`, `#x=${TOKEN}`]) {
      page.close();
      calls = [];
      page = browser(api);
      page.open(`/exit${hash}`);
      await see("Nothing to end here.");
      expect(sent("POST /exit")).toEqual([]);
    }
  });

  it("OUT-05: without an answer it can be tried again, and the token stays in the address", async () => {
    answers["POST /exit"] = () => json({ error: "TRY_AGAIN" }, 503);
    page.open(`/exit#t=${TOKEN}`);
    await see("The server did not answer");
    expect(location.hash).toBe(`#t=${TOKEN}`);
    answers["POST /exit"] = () => json({ result: "ended", facts: FACTS });
    button("Try again").click();
    await see(NUMBERS);
  });

  it.each([500, 401])("EXIT-02: stays when the profile cannot be loaded (%i)", async (status) => {
    answers["GET /me"] = () => json({ error: "X" }, status);
    page.open(`/exit#t=${TOKEN}`);
    await see(NUMBERS);
    await settle();
    await new Promise((r) => setTimeout(r, 1200));
    expect(text()).toContain(NUMBERS);
    // Asked again once after the answer, with one retry; not in circles.
    expect(sent("GET /me").length).toBeLessThanOrEqual(4);
  });

  it.each(["no network", "server error"])(
    "OUT-05: a lost answer (%s), then a used token: says that it does not know",
    async (kind) => {
      let first = true;
      answers["POST /exit"] = () => {
        if (!first) return json({ result: "none" });
        first = false;
        if (kind === "server error") return json({ error: "INTERNAL" }, 500);
        throw new TypeError("Failed to fetch");
      };
      page.open(`/exit#t=${TOKEN}`);
      await see("The first answer was lost", 4000);
      expect(text()).not.toContain("Nothing to end here.");
    },
  );

  it("OUT-05: a request that never arrived: the next one has the real answer", async () => {
    let first = true;
    answers["POST /exit"] = () => {
      if (!first) return json({ result: "ended", facts: FACTS });
      first = false;
      throw new TypeError("Failed to fetch");
    };
    page.open(`/exit#t=${TOKEN}`);
    await see(NUMBERS, 4000);
  });
});
