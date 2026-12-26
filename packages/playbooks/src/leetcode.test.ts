import { PLACEMENT } from "@repo/config";
import { describe, expect, it } from "vitest";
import { LEETCODE_CORE_TAGS, LEETCODE_EASY_PROBLEMS } from "./leetcode";

describe("LeetCode placement content", () => {
  it("lists unique tag and problem slugs", () => {
    for (const list of [LEETCODE_CORE_TAGS, LEETCODE_EASY_PROBLEMS.map((p) => p.slug)]) {
      expect(new Set(list).size).toBe(list.length);
      for (const slug of list) expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
    expect(LEETCODE_CORE_TAGS.length).toBeGreaterThan(PLACEMENT.MAX_WEAK_AREAS);
  });
});
