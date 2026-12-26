import { describe, expect, it } from "vitest";
import { ExternalApiError, fetchLeetcodeProfile, fetchPublicRepo } from "./index";

type Call = { url: string; init: RequestInit };

function fakeFetch(status: number, body: unknown) {
  const calls: Call[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { fn, calls };
}
const offline = (async () => {
  throw new TypeError("fetch failed");
}) as unknown as typeof fetch;

describe("fetchLeetcodeProfile", () => {
  it("returns the canonical username and About Me", async () => {
    const f = fakeFetch(200, {
      data: { matchedUser: { username: "Alice", profile: { aboutMe: "code-1" } } },
    });
    expect(await fetchLeetcodeProfile("alice", f.fn)).toEqual({
      username: "Alice",
      aboutMe: "code-1",
    });
    expect(f.calls[0]?.url).toBe("https://leetcode.com/graphql");
    // The name travels as a GraphQL variable, never inside the query text.
    expect(JSON.parse(String(f.calls[0]?.init.body))).toMatchObject({
      variables: { username: "alice" },
    });
    // S1 decision: no fake User-Agent.
    expect(JSON.stringify(f.calls[0]?.init.headers)).not.toMatch(/user-agent/i);
  });

  it("returns null for an unknown user", async () => {
    const f = fakeFetch(200, { errors: [{ message: "no" }], data: { matchedUser: null } });
    expect(await fetchLeetcodeProfile("nobody", f.fn)).toBeNull();
  });

  it("throws ExternalApiError when LeetCode fails, blocks or changes its schema", async () => {
    for (const fn of [
      fakeFetch(403, "<html>challenge</html>").fn,
      fakeFetch(200, "<html>").fn,
      fakeFetch(200, { data: { other: 1 } }).fn,
      offline,
    ]) {
      await expect(fetchLeetcodeProfile("a", fn)).rejects.toBeInstanceOf(ExternalApiError);
    }
  });
});

describe("fetchPublicRepo", () => {
  it("returns the canonical name of a public repo", async () => {
    const f = fakeFetch(200, { full_name: "Alice/Log", private: false });
    expect(await fetchPublicRepo("alice/log", f.fn)).toEqual({ fullName: "Alice/Log" });
    expect(f.calls[0]?.url).toBe("https://api.github.com/repos/alice/log");
  });

  it("returns null for a missing or private repo", async () => {
    expect(await fetchPublicRepo("a/b", fakeFetch(404, {}).fn)).toBeNull();
    expect(
      await fetchPublicRepo("a/b", fakeFetch(200, { full_name: "a/b", private: true }).fn),
    ).toBeNull();
  });

  it("throws ExternalApiError on rate limits and network errors", async () => {
    await expect(fetchPublicRepo("a/b", fakeFetch(403, {}).fn)).rejects.toBeInstanceOf(
      ExternalApiError,
    );
    await expect(fetchPublicRepo("a/b", offline)).rejects.toBeInstanceOf(ExternalApiError);
  });
});
