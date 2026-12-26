import { describe, expect, it } from "vitest";
import { looksVietnamese } from "../generate";
import {
  buildPlacementPrompt,
  type PlacementPromptInput,
  placementSchema,
  questionTexts,
  sampleTopics,
} from "./placement";

const question = (over: object = {}) => ({
  topicId: "t1",
  question: "What is the derivative of x²?",
  options: ["2x", "x", "x²", "2"],
  answer: 0,
  ...over,
});
const input: PlacementPromptInput = {
  goal: { statement: "Pass the <exam>", metric: "score", target: "8/10" },
  playbook: { name: "Exam", taskTypes: ["Solve exercises"] },
  topics: [{ id: "t1", title: "Derivatives", details: ["chain rule"] }],
  count: 15,
  locale: "vi",
};

describe("placement schema", () => {
  const schema = placementSchema(2, ["t1", "t2"]);
  const ok = (...questions: object[]) => schema.safeParse({ questions }).success;

  it("accepts the exact number of questions over known topics", () => {
    expect(ok(question(), question({ topicId: "t2", question: "Another one?" }))).toBe(true);
  });

  it("rejects a wrong count, an unknown topic (rule 4) and repeated questions", () => {
    expect(ok(question())).toBe(false);
    expect(ok(question(), question({ topicId: "t9", question: "Another one?" }))).toBe(false);
    expect(ok(question(), question())).toBe(false);
  });

  it("rejects repeated options, a wrong number of options and an answer outside them", () => {
    const other = question({ question: "Another one?" });
    expect(ok(other, question({ options: ["2x", " 2X ", "x", "2"] }))).toBe(false);
    expect(ok(other, question({ options: ["2x", "x"] }))).toBe(false);
    expect(ok(other, question({ answer: 4 }))).toBe(false);
  });
});

describe("placement language", () => {
  it("formula and English options do not count against a Vietnamese quiz", () => {
    const quiz = (options: string[]) => ({
      questions: Array.from({ length: 15 }, (_, i) =>
        question({ question: `Câu ${i}: chọn phương án đúng?`, options }),
      ),
    });
    const formulas = quiz(["2x·cos(x) − x²·sin(x)", "x·sin(x) + c", "a·b·c", "x·y·z"]);
    const english = quiz(["She goes to school", "She go to school", "She gone to it", "She is go"]);
    expect(looksVietnamese(questionTexts(formulas), 0.5)).toBe(true);
    expect(looksVietnamese(questionTexts(english), 0.5)).toBe(true);
  });
});

describe("placement prompt", () => {
  it("samples long outlines evenly instead of cutting the end", () => {
    const topics = Array.from({ length: 200 }, (_, i) => i);
    const sample = sampleTopics(topics);
    expect(sample).toHaveLength(40);
    expect(sample[1]).toBe(5);
    expect(sample.at(-1)).toBe(195);
    expect(sampleTopics([1, 2])).toEqual([1, 2]);
  });

  it("asks for the count, lists topics by id and keeps user text as data", () => {
    const { system, prompt } = buildPlacementPrompt(input);
    expect(system).toContain("exactly 15 multiple-choice questions");
    expect(prompt).toContain("t1 | Derivatives | chain rule");
    expect(prompt).toContain("Pass the ‹exam›");
    expect(prompt.trimEnd().endsWith("Viết mọi trường bằng tiếng Việt có dấu đầy đủ.")).toBe(true);
  });
});
