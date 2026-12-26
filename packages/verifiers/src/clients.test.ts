import { describe, expect, it } from "vitest";
import {
  ExternalApiError,
  fetchLeetcodeProfile,
  fetchLeetcodeStats,
  fetchPublicRepo,
  fetchRecentAccepted,
} from "./index";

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

describe("fetchLeetcodeStats", () => {
  const matchedUser = {
    submitStatsGlobal: {
      acSubmissionNum: [
        { difficulty: "All", count: 47 },
        { difficulty: "Easy", count: 13 },
        { difficulty: "Medium", count: 23 },
        { difficulty: "Hard", count: 11 },
      ],
    },
    tagProblemCounts: {
      advanced: [{ tagSlug: "trie", problemsSolved: 1 }],
      intermediate: [{ tagSlug: "graph", problemsSolved: 2 }],
      fundamental: [{ tagSlug: "array", problemsSolved: 29 }],
    },
  };

  it("returns solved counts by difficulty and tag", async () => {
    const f = fakeFetch(200, { data: { matchedUser } });
    expect(await fetchLeetcodeStats("alice", f.fn)).toEqual({
      easy: 13,
      medium: 23,
      hard: 11,
      tagSolved: { trie: 1, graph: 2, array: 29 },
    });
  });

  it("returns null for an unknown user and throws when a difficulty is missing", async () => {
    expect(
      await fetchLeetcodeStats("nobody", fakeFetch(200, { data: { matchedUser: null } }).fn),
    ).toBeNull();
    const partial = { ...matchedUser, submitStatsGlobal: { acSubmissionNum: [] } };
    await expect(
      fetchLeetcodeStats("a", fakeFetch(200, { data: { matchedUser: partial } }).fn),
    ).rejects.toBeInstanceOf(ExternalApiError);
  });
});

describe("fetchRecentAccepted", () => {
  it("returns slugs with their time as an ISO instant", async () => {
    const f = fakeFetch(200, {
      data: { recentAcSubmissionList: [{ titleSlug: "two-sum", timestamp: "1797820895" }] },
    });
    expect(await fetchRecentAccepted("alice", f.fn)).toEqual([
      { slug: "two-sum", at: new Date(1797820895000).toISOString() },
    ]);
  });

  it("throws ExternalApiError when LeetCode fails", async () => {
    await expect(fetchRecentAccepted("a", offline)).rejects.toBeInstanceOf(ExternalApiError);
    await expect(
      fetchRecentAccepted("a", fakeFetch(200, { data: { recentAcSubmissionList: null } }).fn),
    ).rejects.toBeInstanceOf(ExternalApiError);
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
