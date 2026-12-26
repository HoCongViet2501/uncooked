import { describe, expect, it } from "vitest";
import {
  checkPlacementStep,
  pickProblem,
  placementFromStats,
  placementOpen,
  placementSecondsLeft,
  scorePlacementQuiz,
  shuffleOptions,
  solvedInTime,
} from "./placement";

const T = "2026-12-26T02:00:00.000Z";
const item = (topic: string) => ({ topic, answer: 1 });

describe("placement", () => {
  it("ONB-07: only runs at its own step, once", () => {
    expect(checkPlacementStep("placement")).toEqual({ ok: true, value: undefined });
    expect(checkPlacementStep("goal")).toEqual({ ok: false, code: "SOURCES_INCOMPLETE" });
    expect(checkPlacementStep("sources")).toEqual({ ok: false, code: "SOURCES_INCOMPLETE" });
    expect(checkPlacementStep("schedule")).toEqual({ ok: false, code: "PLACEMENT_DONE" });
  });

  it("ONB-08: stays open for the limit plus the grace period", () => {
    const open = (now: string) => placementOpen({ startedAt: T, minutes: 10 }, now);
    expect(open(T)).toBe(true);
    // Browsers wake a hidden tab only about once a minute, so the slack covers more than that.
    expect(open("2026-12-26T02:11:30.000Z")).toBe(true);
    expect(open("2026-12-26T02:11:30.001Z")).toBe(false);
  });

  it("ONB-08: shows the seconds left without the grace period", () => {
    const left = (now: string) => placementSecondsLeft({ startedAt: T, minutes: 10 }, now);
    expect(left(T)).toBe(600);
    expect(left("2026-12-26T02:09:59.500Z")).toBe(1);
    expect(left("2026-12-26T02:10:20.000Z")).toBe(0);
  });

  it("ONB-09: the share of correct answers sets the level at both boundaries", () => {
    const items = Array.from({ length: 20 }, () => item("a"));
    const level = (correct: number) =>
      scorePlacementQuiz(
        items,
        items.map((_, i) => (i < correct ? 1 : 0)),
      ).level;
    expect(level(0)).toBe("beginner");
    expect(level(7)).toBe("beginner");
    expect(level(8)).toBe("intermediate"); // 40%
    expect(level(14)).toBe("intermediate");
    expect(level(15)).toBe("advanced"); // 75%
    expect(level(20)).toBe("advanced");
  });

  it("ONB-09: blank and missing answers are wrong", () => {
    const items = [item("a"), item("a"), item("b")];
    expect(scorePlacementQuiz(items, [1, null])).toEqual({
      level: "beginner",
      weakAreas: ["b", "a"],
      correct: 1,
      total: 3,
    });
  });

  it("ONB-09: weak areas come weakest first, at most five", () => {
    const items = ["a", "a", "b", "b", "c", "c", "d", "e", "f", "g"].map(item);
    const answers = [1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
    expect(scorePlacementQuiz(items, answers).weakAreas).toEqual(["c", "d", "e", "f", "g"]);
    const few = scorePlacementQuiz(items.slice(0, 6), answers.slice(0, 6));
    expect(few.weakAreas).toEqual(["c", "b"]);
  });

  it("ONB-10: solved counts set the level, and a missed problem lowers it by one", () => {
    const level = (medium: number, hard: number, solved: boolean) =>
      placementFromStats({ medium, hard, tagSolved: {}, coreTags: [], solvedInTime: solved }).level;
    expect(level(29, 0, true)).toBe("beginner");
    expect(level(30, 0, true)).toBe("intermediate");
    expect(level(150, 19, true)).toBe("intermediate");
    expect(level(150, 20, true)).toBe("advanced");
    expect(level(150, 20, false)).toBe("intermediate");
    expect(level(30, 0, false)).toBe("beginner");
    expect(level(0, 0, false)).toBe("beginner");
  });

  it("ONB-10: weak areas are core tags below the threshold; an absent tag counts as 0", () => {
    const { weakAreas } = placementFromStats({
      medium: 40,
      hard: 0,
      tagSolved: { array: 90, stack: 9, graph: 2, tree: 10, "game-theory": 0 },
      coreTags: ["array", "stack", "graph", "tree", "greedy"],
      solvedInTime: true,
    });
    expect(weakAreas).toEqual(["greedy", "graph", "stack"]);
  });

  it("ONB-10: only an accepted submission of the given problem inside the limit counts", () => {
    const run = { startedAt: "2026-12-26T02:00:00.900Z", minutes: 10 };
    const solved = (slug: string, at: string) => solvedInTime([{ slug, at }], "two-sum", run);
    expect(solved("two-sum", "2026-12-26T02:05:00.000Z")).toBe(true);
    // LeetCode reports whole seconds, so the starting second counts.
    expect(solved("two-sum", "2026-12-26T02:00:00.000Z")).toBe(true);
    expect(solved("two-sum", "2026-12-26T01:59:59.000Z")).toBe(false);
    expect(solved("two-sum", "2026-12-26T02:10:01.000Z")).toBe(false);
    expect(solved("3sum", "2026-12-26T02:05:00.000Z")).toBe(false);
    expect(solvedInTime([], "two-sum", run)).toBe(false);
  });

  it("ONB-10: the given problem is not one accepted recently, unless all were", () => {
    const pool = ["a", "b", "c"];
    expect(pickProblem(pool, ["a"], 0)).toBe("b");
    expect(pickProblem(pool, ["a"], 0.99)).toBe("c");
    expect(pickProblem(pool, pool, 0.5)).toBe("b");
  });

  it("ONB-09: options are shuffled and the answer follows its option", () => {
    const question = { options: ["right", "b", "c", "d"], answer: 0 };
    const seen = new Set<number>();
    for (let i = 0; i < 24; i++) {
      let n = i;
      const shuffled = shuffleOptions(question, () => {
        n = (n * 7 + 3) % 24;
        return (n + 0.5) / 24;
      });
      expect(shuffled.options[shuffled.answer]).toBe("right");
      expect([...shuffled.options].sort()).toEqual([...question.options].sort());
      seen.add(shuffled.answer);
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3]);
    expect(question.options[0]).toBe("right");
  });
});
