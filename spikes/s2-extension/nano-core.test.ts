import { describe, expect, it } from "vitest";
import { FIXTURES, buildClassifyPrompt, parseVerdict, scoreRuns } from "./nano-core.js";

describe("S4 nano-core", () => {
  it("fixtures are 10 related and 10 unrelated, domain and title only", () => {
    expect(FIXTURES).toHaveLength(20);
    expect(FIXTURES.filter((f) => f.expected === "related")).toHaveLength(10);
    for (const f of FIXTURES) {
      expect(Object.keys(f.tab).sort()).toEqual(["domain", "title"]);
      expect(f.tab.domain).not.toMatch(/[/:]/); // no URL, no path (rule 9)
    }
  });

  it("prompt includes task title, allowed domains and tab data", () => {
    const prompt = buildClassifyPrompt(
      { title: "Two Sum — hash map", allowedDomains: ["leetcode.com"] },
      { domain: "stackoverflow.com", title: "Two sum hash map javascript" },
    );
    expect(prompt).toContain("Two Sum — hash map");
    expect(prompt).toContain("leetcode.com");
    expect(prompt).toContain("stackoverflow.com");
    expect(prompt).toContain("Two sum hash map javascript");
  });

  it("parseVerdict reads constrained JSON", () => {
    expect(parseVerdict('{"verdict":"unrelated"}')).toBe("unrelated");
  });

  it("parseVerdict returns null on garbage", () => {
    expect(parseVerdict("maybe")).toBeNull();
    expect(parseVerdict('{"verdict":"perhaps"}')).toBeNull();
  });

  it("scoreRuns computes accuracy and latency percentiles", () => {
    const score = scoreRuns([
      { expected: "related", got: "related", ms: 100 },
      { expected: "unrelated", got: "related", ms: 300 },
      { expected: "unrelated", got: null, ms: 200 },
      { expected: "related", got: "related", ms: 400 },
    ]);
    expect(score).toEqual({ total: 4, correct: 2, accuracy: 0.5, invalid: 1, p50Ms: 300, maxMs: 400 });
  });
});
