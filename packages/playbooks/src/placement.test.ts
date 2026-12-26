import { describe, expect, it } from "vitest";
import { placementTopics } from "./placement";
import { PLAYBOOKS } from "./registry";

describe("placement topics", () => {
  it("every quiz playbook without material names its own topics in both languages", () => {
    const quizzes = PLAYBOOKS.filter((p) => p.placement.kind === "quiz" && !p.acceptsMaterials);
    expect(quizzes.length).toBeGreaterThan(0);
    for (const playbook of quizzes)
      for (const locale of ["vi", "en"] as const) {
        const titles = placementTopics(playbook.slug, locale).map((t) => t.title);
        expect(titles.length).toBeGreaterThanOrEqual(3);
        expect(new Set(titles).size).toBe(titles.length);
      }
    expect(placementTopics("unknown", "vi")).toEqual([]);
  });
});
