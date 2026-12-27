import type { Profile } from "@repo/core";
import { describe, expect, it, vi } from "vitest";
import { createApp, type Deps } from "./app";
import type { ProfileStore } from "./store";
import { step3 } from "./test-stubs";

const ORIGIN = "http://localhost:5173";
const USER = "00000000-0000-0000-0000-00000000000a";
const OTHER = "00000000-0000-0000-0000-00000000000b";

function setup(
  initial: Partial<Profile> = {},
  activeContract = false,
  broken: Partial<ProfileStore> = {},
) {
  const profiles = new Map<string, Profile>([
    [USER, { displayName: null, timezone: "UTC", ageConfirmed: false, locale: "vi", ...initial }],
    [OTHER, { displayName: "other", timezone: "Asia/Tokyo", ageConfirmed: true, locale: "en" }],
  ]);
  const store: ProfileStore = {
    getProfile: async (id) => profiles.get(id) ?? null,
    saveProfile: async (id, p) => {
      profiles.set(id, p);
    },
    hasActiveContract: async () => activeContract,
    ...broken,
  };
  const deps: Deps = {
    allowedOrigin: ORIGIN,
    verifyToken: async (token) => (token === "good" ? USER : token === "other" ? OTHER : null),
    store,
    onboarding: {
      getDraft: async () => null,
      startDraft: async () => {
        throw new Error("unused");
      },
      saveGoal: async () => true,
    },
    normalizeGoal: async () => {
      throw new Error("unused");
    },
    now: () => "2026-12-25T02:00:00.000Z",
    ...step3,
  };
  return { app: createApp(deps), profiles };
}

const auth = (token = "good") => ({ Authorization: `Bearer ${token}` });
const put = (body: unknown, token = "good") => ({
  method: "PUT",
  headers: { ...auth(token), "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

describe("api app", () => {
  it("GET /health returns ok and app name", async () => {
    const res = await setup().app.request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, app: "Uncooked" });
  });

  it("unknown route returns 404", async () => {
    expect((await setup().app.request("/nope")).status).toBe(404);
  });
});

describe("an unexpected error", () => {
  // supabase-js answers with plain objects, which the stores throw as they are.
  it.each([
    { code: "42501", message: "permission denied for table profiles", details: "a@b.example" },
    new Error("down"),
  ])("is a 500 that the web app can read, with one line in the log: %o", async (failure) => {
    const lines: unknown[][] = [];
    const error = vi.spyOn(console, "error").mockImplementation((...line) => {
      lines.push(line);
    });
    const { app } = setup({}, false, {
      getProfile: async () => {
        throw failure;
      },
    });
    const res = await app.request("/me?x=1", { headers: { ...auth(), Origin: ORIGIN } });
    error.mockRestore();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "INTERNAL" });
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(ORIGIN);
    expect(lines).toEqual([
      [
        "request failed",
        {
          method: "GET",
          path: "/me",
          reason: expect.stringMatching(/permission denied|Error: down/),
        },
      ],
    ]);
    expect(JSON.stringify(lines)).not.toContain("a@b.example");
  });
});

describe("authentication", () => {
  it("rejects a missing, malformed or invalid token with 401", async () => {
    const { app } = setup();
    expect((await app.request("/me")).status).toBe(401);
    expect((await app.request("/me", { headers: { Authorization: "Basic good" } })).status).toBe(
      401,
    );
    expect((await app.request("/me", { headers: auth("forged") })).status).toBe(401);
  });

  it("GET /me returns only the caller's profile", async () => {
    const { app } = setup();
    const res = await app.request("/me", { headers: auth() });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      profile: { displayName: null, timezone: "UTC", ageConfirmed: false, locale: "vi" },
      ready: false,
      hasActiveContract: false,
      onboarding: null,
    });
  });
});

describe("PUT /me/profile", () => {
  it("PROF-01: saving without the 18+ confirmation is rejected", async () => {
    const { app, profiles } = setup();
    const res = await app.request("/me/profile", put({ timezone: "Asia/Ho_Chi_Minh" }));
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "AGE_NOT_CONFIRMED" });
    expect(profiles.get(USER)?.timezone).toBe("UTC");
  });

  it("PROF-01: confirming 18+ with a timezone makes the profile ready", async () => {
    const { app, profiles } = setup();
    const res = await app.request(
      "/me/profile",
      put({ ageConfirmed: true, timezone: "Asia/Ho_Chi_Minh", displayName: " An " }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      ready: true,
      profile: { timezone: "Asia/Ho_Chi_Minh", displayName: "An" },
    });
    expect(profiles.get(USER)?.ageConfirmed).toBe(true);
    expect(profiles.get(OTHER)?.timezone).toBe("Asia/Tokyo");
  });

  it("PROF-02: an invalid zone is 422; a change under an active contract is 409", async () => {
    const invalid = await setup({ ageConfirmed: true }).app.request(
      "/me/profile",
      put({ timezone: "Mars/Olympus" }),
    );
    expect(invalid.status).toBe(422);
    expect(await invalid.json()).toEqual({ error: "INVALID_TIMEZONE" });
    const bound = setup({ ageConfirmed: true }, true);
    const res = await bound.app.request("/me/profile", put({ timezone: "Asia/Tokyo" }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "TZ_CHANGE_REQUIRES_REQUEST" });
  });

  it("rejects a malformed body with 400 and writes nothing", async () => {
    const { app, profiles } = setup();
    for (const body of [
      { ageConfirmed: "yes" },
      { locale: "fr" },
      { timezone: "x".repeat(65) },
      { extra: 1 },
    ]) {
      expect((await app.request("/me/profile", put(body))).status).toBe(400);
    }
    const raw = await app.request("/me/profile", {
      method: "PUT",
      headers: { ...auth(), "Content-Type": "application/json" },
      body: "{",
    });
    expect(raw.status).toBe(400);
    expect(profiles.get(USER)?.ageConfirmed).toBe(false);
  });

  it("requires a valid token", async () => {
    const { app } = setup();
    expect((await app.request("/me/profile", put({ ageConfirmed: true }, "forged"))).status).toBe(
      401,
    );
  });
});

describe("CORS", () => {
  it("allows the app origin and no other", async () => {
    const { app } = setup();
    const preflight = (origin: string) =>
      app.request("/me", {
        method: "OPTIONS",
        headers: {
          Origin: origin,
          "Access-Control-Request-Method": "GET",
          "Access-Control-Request-Headers": "authorization",
        },
      });
    expect((await preflight(ORIGIN)).headers.get("Access-Control-Allow-Origin")).toBe(ORIGIN);
    expect(
      (await preflight("https://evil.example")).headers.get("Access-Control-Allow-Origin"),
    ).toBeNull();
  });
});
