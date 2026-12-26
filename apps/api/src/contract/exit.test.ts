import { RULES } from "@repo/config";
import type { ContractLife, DisciplineRecord } from "@repo/core";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { hashToken } from "../extension/token";
import { step3 } from "../test-stubs";
import type { ExitStore } from "./exit-store";
import { parseExit } from "./exit-store";

const USER = "00000000-0000-4000-8000-00000000000a";
const NOW = "2026-12-07T13:10:00.000Z";
const TOKEN = "b".repeat(43);
const OTHER = "c".repeat(43);

/** As load_exit gives it. */
const row = (over: object = {}) => ({
  id: "c1",
  revision: 4,
  status: "active",
  signedAt: "2026-10-01T03:00:00+00:00",
  lastWarningSentAt: null as string | null,
  work: {
    signedAt: "2026-10-01T03:00:00+00:00",
    streak: 6,
    passed: 9,
    debts: 2,
    sessions: [
      {
        startedAt: "2026-12-06T13:00:00+00:00",
        endedAt: "2026-12-06T14:10:00+00:00",
        timeboxMin: 45,
        active: false,
      },
    ],
  },
  ...over,
});
const FACTS = { days: 30, minutes: 70, passed: 9, debts: 2, streak: 6 };

type Ended = { contract: ContractLife; discipline: DisciplineRecord[]; tokenHash: string | null };
let contract: ReturnType<typeof row> | null;
let otherSeenAt: string | null;
/** Hashes of the uninstall tokens that still work. */
let tokens: string[];
let ended: Ended[];
let events: unknown[];
/** Runs before each write, to let another writer in between. */
let beforeEnd: () => void;
let app: ReturnType<typeof createApp>;

/** Behaves like load_exit and end_contract. */
const exits: ExitStore = {
  byUser: async () => parseExit({ otherSeenAt: null, contract }),
  byToken: async (hash) => (tokens.includes(hash) ? parseExit({ otherSeenAt, contract }) : null),
  async end(change, tokenHash) {
    beforeEnd();
    if (tokenHash !== null && !tokens.includes(tokenHash)) return false;
    if (change !== null) {
      if (contract === null || change.revision !== contract.revision) return false;
      if (change.contract.status === "active") contract.revision += 1;
      else {
        ended.push({ contract: change.contract, discipline: change.discipline, tokenHash });
        contract = null;
      }
    }
    tokens = tokens.filter((t) => t !== tokenHash);
    return true;
  },
};

beforeEach(async () => {
  contract = row();
  otherSeenAt = null;
  tokens = [await hashToken(TOKEN)];
  ended = [];
  events = [];
  beforeEnd = () => {};
  app = createApp({
    ...step3,
    exits,
    tasks: { ...step3.tasks, now: () => NOW, emit: (_id, list) => events.push(...list) },
    allowedOrigin: "https://app.example",
    verifyToken: async (token) => (token === "user" ? USER : null),
    store: {
      getProfile: async () => ({
        displayName: null,
        timezone: "Asia/Ho_Chi_Minh",
        ageConfirmed: true,
        locale: "vi",
      }),
      saveProfile: async () => {},
      hasActiveContract: async () => contract !== null,
    },
    onboarding: {
      getDraft: async () => null,
      startDraft: async () => {
        throw new Error("unused");
      },
      saveGoal: async () => false,
    },
    normalizeGoal: async () => {
      throw new Error("unused");
    },
    now: () => NOW,
  });
});

async function call(method: string, path: string, body?: unknown, auth = true) {
  const answer = await app.request(path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(auth ? { Authorization: "Bearer user" } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: answer.status, body: await answer.json() };
}
const end = (phrase: unknown, auth = true) => call("POST", "/contract/terminate", { phrase }, auth);
/** The page has no session. */
const leave = (token: unknown) => call("POST", "/exit", { token }, false);

describe("ending in the app", () => {
  it("OUT-01: the numbers before anything ends", async () => {
    expect(await call("GET", "/contract/exit")).toEqual({ status: 200, body: { facts: FACTS } });
    contract = null;
    expect(await call("GET", "/contract/exit")).toEqual({ status: 200, body: { facts: null } });
  });

  it("EXIT-01, OUT-02: the typed phrase ends it, with the warning noted", async () => {
    expect(await end(" Kết  thúc".toLowerCase())).toEqual({ status: 200, body: { facts: FACTS } });
    expect(ended).toEqual([
      {
        contract: {
          status: "terminated",
          signedAt: "2026-10-01T03:00:00.000Z",
          lastWarningSentAt: NOW,
        },
        discipline: [],
        tokenHash: null,
      },
    ]);
    expect(events).toEqual([{ type: "CONTRACT_TERMINATED" }]);
    expect((await end("kết thúc")).body).toEqual({ error: "NO_CONTRACT" });
  });

  it("OUT-02: the phrase of any language, and nothing else", async () => {
    for (const wrong of ["", "ket thuc", "kết thúc!", "end"])
      expect(await end(wrong)).toEqual({ status: 409, body: { error: "PHRASE_MISMATCH" } });
    expect(ended).toEqual([]);
    expect((await end("end contract")).status).toBe(200);
  });

  it("only for the signed-in user, with a body that can be read", async () => {
    expect((await end("kết thúc", false)).status).toBe(401);
    expect((await call("GET", "/contract/exit", undefined, false)).status).toBe(401);
    expect((await end(3)).status).toBe(400);
    expect((await end("x".repeat(1000))).status).toBe(400);
    expect(ended).toEqual([]);
  });

  it("OUT-03: decides again when the contract changed, three times at most", async () => {
    beforeEnd = () => {
      if (contract !== null && contract.revision < 6)
        contract = { ...contract, revision: contract.revision + 1 };
    };
    expect((await end("kết thúc")).status).toBe(200);
    contract = row({ revision: 0 });
    beforeEnd = () => {
      if (contract !== null) contract = { ...contract, revision: contract.revision + 1 };
    };
    expect(await end("kết thúc")).toEqual({ status: 503, body: { error: "TRY_AGAIN" } });
  });

  it("EXIT-03: an earlier warning keeps its time", async () => {
    contract = row({ lastWarningSentAt: "2026-12-01T00:00:00+00:00" });
    await end("kết thúc");
    expect(ended[0]?.contract.lastWarningSentAt).toBe("2026-12-01T00:00:00.000Z");
  });
});

describe("removing the extension", () => {
  it("EXIT-02: a valid token gives the contract up, without a session", async () => {
    expect(await leave(TOKEN)).toEqual({ status: 200, body: { result: "ended", facts: FACTS } });
    expect(ended).toEqual([
      {
        contract: {
          status: "abandoned",
          signedAt: "2026-10-01T03:00:00.000Z",
          lastWarningSentAt: NOW,
        },
        discipline: [{ kind: "abandoned", at: NOW }],
        tokenHash: await hashToken(TOKEN),
      },
    ]);
    expect(events).toEqual([
      { type: "CONTRACT_ABANDONED" },
      { type: "LAST_WARNING", channel: "page" },
    ]);
  });

  it("EXIT-05, OUT-05: a wrong token, a used one and no contract all look the same", async () => {
    const none = { status: 200, body: { result: "none" } };
    expect(await leave(OTHER)).toEqual(none);
    expect(contract).not.toBeNull();
    await leave(TOKEN);
    contract = row();
    expect(await leave(TOKEN)).toEqual(none);
    expect(contract).not.toBeNull();
    tokens = [await hashToken(TOKEN)];
    contract = null;
    expect(await leave(TOKEN)).toEqual(none);
  });

  it("OUT-04: a token is used up also without a contract, so it cannot end a later one", async () => {
    contract = null;
    await leave(TOKEN);
    expect(tokens).toEqual([]);
    contract = row();
    await leave(TOKEN);
    expect(ended).toEqual([]);
  });

  it("EXIT-02: while another browser reports, the contract goes on and this one is forgotten", async () => {
    otherSeenAt = "2026-12-05T13:10:00+00:00";
    expect(await leave(TOKEN)).toEqual({
      status: 200,
      body: { result: "kept", otherSeenAt: "2026-12-05T13:10:00.000Z" },
    });
    expect(ended).toEqual([]);
    expect(events).toEqual([]);
    expect(tokens).toEqual([]);
  });

  it("OUT-03: two browsers removed at the same moment: the second one ends the contract", async () => {
    tokens = [await hashToken(TOKEN), await hashToken(OTHER)];
    otherSeenAt = "2026-12-07T13:00:00+00:00";
    beforeEnd = () => {
      // The other request is through between the reading and the writing of this one.
      if (tokens.length === 2 && contract !== null) {
        contract = { ...contract, revision: contract.revision + 1 };
        otherSeenAt = null;
        tokens = tokens.slice(0, 1);
      }
    };
    expect((await leave(TOKEN)).body).toMatchObject({ result: "ended" });
  });

  it("EXIT-02: a browser that was silent for longer does not count", async () => {
    otherSeenAt = new Date(Date.parse(NOW) - RULES.ABANDON_GAP_H * 3_600_000).toISOString();
    expect((await leave(TOKEN)).body).toMatchObject({ result: "ended" });
  });

  it("OUT-03: decides again when something changed; a token used meanwhile is neutral", async () => {
    let first = true;
    beforeEnd = () => {
      if (first && contract !== null) contract = { ...contract, revision: 5 };
      first = false;
    };
    expect((await leave(TOKEN)).body).toMatchObject({ result: "ended" });
    contract = row();
    tokens = [await hashToken(TOKEN)];
    beforeEnd = () => {
      tokens = [];
    };
    expect((await leave(TOKEN)).body).toEqual({ result: "none" });
    contract = row({ revision: 0 });
    tokens = [await hashToken(TOKEN)];
    beforeEnd = () => {
      if (contract !== null) contract = { ...contract, revision: contract.revision + 1 };
    };
    expect(await leave(TOKEN)).toEqual({ status: 503, body: { error: "TRY_AGAIN" } });
  });

  it("OUT-05: what is no token is refused before anything is read", async () => {
    for (const token of ["", "short", "x".repeat(44), `${"b".repeat(42)}/`, 5, null])
      expect(await leave(token)).toEqual({ status: 400, body: { error: "INVALID_BODY" } });
    expect(
      (await call("GET", "/exit", undefined, false).catch(() => ({ status: 404 }))).status,
    ).toBe(404);
  });
});
