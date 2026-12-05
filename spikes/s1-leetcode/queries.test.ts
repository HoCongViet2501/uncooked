import { describe, expect, it } from "vitest";
import { fetchAboutMe, fetchRecentAc } from "./queries";

function fakeFetch(status: number, body: string): typeof fetch {
  return (async () => new Response(body, { status })) as typeof fetch;
}

describe("S1 leetcode queries", () => {
  it("fetchRecentAc parses timestamps to numbers", async () => {
    const body = JSON.stringify({
      data: {
        recentAcSubmissionList: [
          { id: "1", title: "Two Sum", titleSlug: "two-sum", timestamp: "1764950400" },
        ],
      },
    });
    const result = await fetchRecentAc("someone", 20, fakeFetch(200, body));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data[0]?.timestamp).toBe(1764950400);
    expect(result.data[0]?.titleSlug).toBe("two-sum");
  });

  it("fetchAboutMe returns the about-me text", async () => {
    const body = JSON.stringify({
      data: { matchedUser: { username: "someone", profile: { aboutMe: "UNCOOKED-ABC123" } } },
    });
    const result = await fetchAboutMe("someone", fakeFetch(200, body));
    expect(result).toMatchObject({ ok: true, data: "UNCOOKED-ABC123", status: 200 });
  });

  it("fetchAboutMe returns null for unknown user", async () => {
    const body = JSON.stringify({ data: { matchedUser: null } });
    const result = await fetchAboutMe("nobody", fakeFetch(200, body));
    expect(result).toMatchObject({ ok: true, data: null });
  });

  it("non-JSON 403 is reported with body snippet", async () => {
    const result = await fetchRecentAc(
      "someone",
      20,
      fakeFetch(403, "<html><title>Just a moment...</title></html>"),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.status).toBe(403);
    expect(result.bodySnippet).toContain("Just a moment");
  });

  it("network error is reported, not thrown", async () => {
    const failing = (async () => {
      throw new TypeError("network down");
    }) as typeof fetch;
    const result = await fetchAboutMe("someone", failing);
    expect(result).toMatchObject({ ok: false, status: 0 });
  });
});
