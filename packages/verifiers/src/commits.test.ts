import { describe, expect, it } from "vitest";
import { ExternalApiError, fetchCommits, matchesGlob } from "./index";

const SINCE = "2026-12-07T13:00:00.000Z";
const UNTIL = "2026-12-07T14:00:00.000Z";
const query = { repo: "alice/log", author: "alice", since: SINCE, until: UNTIL };

function github(routes: Record<string, { status?: number; body: unknown }>) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string> });
    const route = Object.entries(routes).find(([path]) =>
      new URL(url).pathname.endsWith(path),
    )?.[1];
    return new Response(JSON.stringify(route?.body ?? {}), { status: route?.status ?? 200 });
  }) as unknown as typeof fetch;
  return { fn, calls };
}
const file = (filename: string, additions: number, patch?: string) => ({
  filename,
  additions,
  ...(patch === undefined ? {} : { patch }),
});

describe("fetchCommits", () => {
  it("VER-02: reads the files of the user's own commits in the time range", async () => {
    const g = github({
      "/commits": {
        body: [
          { sha: "a1", parents: [{}] },
          { sha: "m1", parents: [{}, {}] },
        ],
      },
      "/commits/a1": { body: { files: [file("notes/x.md", 12, "+line"), file("big.bin", 0)] } },
    });
    expect(await fetchCommits(query, g.fn)).toEqual([
      {
        sha: "a1",
        files: [
          { path: "notes/x.md", added: 12, patch: "+line" },
          { path: "big.bin", added: 0, patch: "" },
        ],
      },
    ]);
    const list = new URL(g.calls[0]?.url ?? "");
    expect(Object.fromEntries(list.searchParams)).toMatchObject({
      author: "alice",
      since: SINCE,
      until: UNTIL,
    });
    expect(g.calls).toHaveLength(2); // a merge brings in other people's work
    expect(g.calls[0]?.headers).not.toHaveProperty("Authorization");
  });

  it("VER-02: asks only for commits under the path that counts", async () => {
    const g = github({ "/commits": { body: [] } });
    await fetchCommits({ ...query, pathGlob: "notes/**" }, g.fn);
    await fetchCommits({ ...query, pathGlob: "**/*.md" }, g.fn);
    const paths = g.calls.map((c) => new URL(c.url).searchParams.get("path"));
    expect(paths).toEqual(["notes", null]);
  });

  it("sends the token only when there is one", async () => {
    const g = github({ "/commits": { body: [] } });
    await fetchCommits({ ...query, token: "t" }, g.fn);
    expect(g.calls[0]?.headers.Authorization).toBe("Bearer t");
  });

  it("an empty or missing repository has no commits; a refusal is an outage", async () => {
    for (const status of [404, 409]) {
      const g = github({ "/commits": { status, body: {} } });
      expect(await fetchCommits(query, g.fn)).toEqual([]);
    }
    const limited = github({ "/commits": { status: 403, body: {} } });
    await expect(fetchCommits(query, limited.fn)).rejects.toBeInstanceOf(ExternalApiError);
  });

  it("refuses a repository name that would change the path", async () => {
    const g = github({});
    expect(await fetchCommits({ ...query, repo: "alice/../../user" }, g.fn)).toEqual([]);
    expect(g.calls).toEqual([]);
  });
});

describe("matchesGlob", () => {
  it("VER-02: only files under the pattern count", () => {
    expect(matchesGlob("notes/a.md", "notes/**")).toBe(true);
    expect(matchesGlob("notes/2026/a.md", "notes/**")).toBe(true);
    expect(matchesGlob("notes.md", "notes/**")).toBe(false);
    expect(matchesGlob("x/notes/a.md", "notes/**")).toBe(false);
    expect(matchesGlob("notes/a/b.md", "notes/*.md")).toBe(false);
    expect(matchesGlob("notes/axmd", "notes/*.md")).toBe(false);
    expect(matchesGlob("anything", undefined)).toBe(true);
  });
});
