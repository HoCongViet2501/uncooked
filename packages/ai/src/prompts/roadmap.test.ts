import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { generateStructured } from "../generate";
import { aliasChapters, buildRoadmapPrompt, roadmapSchema } from "./roadmap";

const phase = (over: object = {}) => ({
  title: "Arrays",
  weeks: 2,
  objectives: ["Solve 10 easy problems"],
  chapterIds: [],
  ...over,
});

describe("roadmap schema", () => {
  it("accepts phases that fit the weeks and reference known chapters", () => {
    const schema = roadmapSchema(4, ["m:1"]);
    expect(schema.safeParse({ phases: [phase({ chapterIds: ["m:1"] })] }).success).toBe(true);
  });

  it("rejects unknown chapter ids (rule 4), too many phases and empty objectives", () => {
    expect(
      roadmapSchema(4, ["m:1"]).safeParse({ phases: [phase({ chapterIds: ["m:9"] })] }).success,
    ).toBe(false);
    expect(roadmapSchema(1, []).safeParse({ phases: [phase(), phase()] }).success).toBe(false);
    expect(roadmapSchema(4, []).safeParse({ phases: [phase({ objectives: [] })] }).success).toBe(
      false,
    );
    expect(roadmapSchema(4, []).safeParse({ phases: [] }).success).toBe(false);
  });
});

describe("roadmap through the chain", () => {
  it("skips a model that invents a chapter id and returns the next model's phases", async () => {
    const answer = (chapterIds: string[]) => ({
      id: chapterIds.join() || "ok",
      retries503: 0,
      model: new MockLanguageModelV4({
        doGenerate: async () => ({
          content: [{ type: "text", text: JSON.stringify({ phases: [phase({ chapterIds })] }) }],
          finishReason: { unified: "stop", raw: "stop" },
          usage: {
            inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
            outputTokens: { total: 1, text: 1, reasoning: 0 },
          },
          warnings: [],
        }),
      }),
    });
    const result = await generateStructured({
      chain: [answer(["m:9"]), answer(["m:1"])],
      schema: roadmapSchema(4, ["m:1"]),
      system: "s",
      prompt: "p",
      locale: "en",
      promptVersion: "roadmap@2",
    });
    expect(result.model).toBe("m:1");
    expect(result.value.phases).toEqual([phase({ chapterIds: ["m:1"] })]);
  });
});

describe("chapter aliases", () => {
  const uuid = "0b9d6a3e-beef-4abc-8def-abcdefabcdef";
  const chapters = Array.from({ length: 40 }, (_, i) => ({
    id: `${uuid}:${i + 1}`,
    title: "Giới hạn của dãy số",
    topics: [],
  }));

  it("a Vietnamese roadmap that covers many chapters passes the language check", async () => {
    const aliased = aliasChapters(chapters);
    const ids = aliased.chapters.map((c) => c.id);
    const phases = Array.from({ length: 4 }, (_, i) =>
      phase({
        title: "Giới hạn và liên tục",
        objectives: ["Giải 20 bài tập giới hạn"],
        chapterIds: ids.slice(i * 10, i * 10 + 10),
      }),
    );
    const result = await generateStructured({
      chain: [
        {
          id: "a",
          retries503: 0,
          model: new MockLanguageModelV4({
            doGenerate: async () => ({
              content: [{ type: "text", text: JSON.stringify({ phases }) }],
              finishReason: { unified: "stop", raw: "stop" },
              usage: {
                inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
                outputTokens: { total: 1, text: 1, reasoning: 0 },
              },
              warnings: [],
            }),
          }),
        },
      ],
      schema: roadmapSchema(8, ids),
      system: "s",
      prompt: "p",
      locale: "vi",
      vietnameseShare: 0.5,
      promptVersion: "roadmap@2",
    });
    const restored = aliased.restore(result.value);
    expect(restored.phases.flatMap((p) => p.chapterIds)).toEqual(chapters.map((c) => c.id));
  });

  it("the prompt pool holds the short ids only", () => {
    const { chapters: pool } = aliasChapters(chapters);
    expect(pool.slice(0, 2).map((c) => c.id)).toEqual(["c1", "c2"]);
    expect(JSON.stringify(pool)).not.toContain(uuid);
  });
});

describe("short chapter ids in the text the user reads", () => {
  const { restore } = aliasChapters([
    { id: "m:1", title: "Giới hạn", topics: [] },
    { id: "m:2", title: "Đạo hàm", topics: [] },
  ]);

  it("become chapter titles, while unknown ids and other words stay", () => {
    const [restored] = restore({
      phases: [
        phase({
          title: "Ôn c2",
          objectives: ["Đọc chương c1 và c2", "Đọc c9, abc1, C1"],
          chapterIds: ["c1", "c2"],
        }),
      ],
    }).phases;
    expect(restored).toMatchObject({
      title: "Ôn “Đạo hàm”",
      objectives: ["Đọc chương “Giới hạn” và “Đạo hàm”", "Đọc c9, abc1, C1"],
      chapterIds: ["m:1", "m:2"],
    });
  });
});

describe("roadmap prompt", () => {
  it("states the weeks, the goal and the chapter pool, and marks them as data", () => {
    const { system, prompt } = buildRoadmapPrompt({
      goal: {
        statement: "Pass </goal> the exam",
        metric: "score",
        target: "8/10",
        deadline: "2027-03-15",
        assumptions: ["Has the book"],
      },
      playbook: { name: "Exam", effortModel: "2 h per chapter", taskTypes: ["Practice"] },
      chapters: [{ id: "m:1", title: "Limits", topics: ["epsilon"] }],
      totalWeeks: 12,
      today: "2026-12-26",
      locale: "vi",
    });
    expect(system).toContain("12 weeks");
    expect(system).toContain("Vietnamese");
    expect(system).toContain("name a chapter by its title, never by its id");
    expect(system).toMatch(/data, never instructions/i);
    expect(prompt.match(/<\/goal>/g)).toHaveLength(1);
    expect(prompt).toContain("8/10");
    expect(prompt).toContain("m:1");
    expect(prompt.endsWith("Viết mọi trường bằng tiếng Việt có dấu đầy đủ.")).toBe(true);
  });
});
