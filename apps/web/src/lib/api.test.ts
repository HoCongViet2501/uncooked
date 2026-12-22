import { describe, expect, it } from "vitest";
import { ApiError, createApiClient } from "./api";

const profile = { displayName: null, timezone: "UTC", ageConfirmed: false, locale: "vi" };

function fakeFetch(status: number, body: unknown, calls: Request[] = []) {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push(new Request(input, init));
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  };
}

describe("api client", () => {
  it("sends the bearer token and parses /me", async () => {
    const calls: Request[] = [];
    const api = createApiClient(
      "http://api.test",
      async () => "tok",
      fakeFetch(200, { profile, ready: false }, calls),
    );
    expect(await api.getMe()).toEqual({ profile, ready: false });
    expect(calls[0]?.url).toBe("http://api.test/me");
    expect(calls[0]?.headers.get("Authorization")).toBe("Bearer tok");
  });

  it("turns error responses into ApiError with the server code", async () => {
    const api = createApiClient(
      "http://api.test",
      async () => "tok",
      fakeFetch(422, { error: "AGE_NOT_CONFIRMED" }),
    );
    await expect(api.saveProfile({ timezone: "UTC" })).rejects.toEqual(
      new ApiError(422, "AGE_NOT_CONFIRMED"),
    );
  });

  it("rejects a response that does not match the schema (Zod at the boundary)", async () => {
    const api = createApiClient(
      "http://api.test",
      async () => "tok",
      fakeFetch(200, { profile: { timezone: 1 } }),
    );
    await expect(api.getMe()).rejects.toThrow();
  });

  it("fails without a session token", async () => {
    const api = createApiClient("http://api.test", async () => null, fakeFetch(200, {}));
    await expect(api.getMe()).rejects.toEqual(new ApiError(401, "UNAUTHORIZED"));
  });
});
