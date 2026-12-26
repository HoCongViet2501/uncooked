import { describe, expect, it } from "vitest";
import { candidateUrl, FALLBACK_CANDIDATES, isRecallType, PLAYBOOKS } from "./index";

describe("candidate links", () => {
  it("are built by code from the source and id", () => {
    expect(candidateUrl("leetcode_pool", "two-sum")).toBe("https://leetcode.com/problems/two-sum/");
    expect(candidateUrl("review_queue", "two-sum")).toBe("https://leetcode.com/problems/two-sum/");
    expect(candidateUrl("hf_models", "Qwen/Qwen3.5-4B")).toBe(
      "https://huggingface.co/Qwen/Qwen3.5-4B",
    );
    expect(candidateUrl("github_repos", "ollama/ollama")).toBe("https://github.com/ollama/ollama");
    expect(candidateUrl("user_materials", "m1:c1")).toBeNull();
  });

  it("refuse ids that could leave the site or its path", () => {
    for (const id of [
      "../login",
      "a/b/c",
      "a/..",
      "a b/c",
      "a/b?x=1",
      "//evil.test",
      "a/b#x",
      "",
    ]) {
      expect(candidateUrl("github_repos", id)).toBeNull();
      expect(candidateUrl("hf_models", id)).toBeNull();
      expect(candidateUrl("leetcode_pool", id)).toBeNull();
    }
  });
});

describe("fallback candidates", () => {
  it("every shared source has some, all with a valid link", () => {
    for (const source of ["leetcode_pool", "hf_models", "github_repos"] as const) {
      const rows = FALLBACK_CANDIDATES[source];
      expect(rows.length).toBeGreaterThanOrEqual(8);
      expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
      for (const row of rows) expect(candidateUrl(source, row.id)).not.toBeNull();
    }
    const levels = FALLBACK_CANDIDATES.leetcode_pool.map((r) => r.difficulty);
    expect(new Set(levels)).toEqual(new Set(["easy", "medium", "hard"]));
  });

  it("only quiz-only tasks on the user's material are recall tasks", () => {
    const recall = PLAYBOOKS.flatMap((p) => p.taskTypes).filter(isRecallType);
    expect(recall.map((t) => t.id)).toEqual(["exam_recall"]);
  });
});
