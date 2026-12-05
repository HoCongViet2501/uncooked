import { describe, expect, it } from "vitest";
import { POOL } from "./fixture";
import { validateDayPlan } from "./validate";

function task(candidateId: string, overrides: Record<string, unknown> = {}) {
  return {
    candidateId,
    taskType: "leetcode",
    title: "Giải bài two pointers",
    why: "Tag two-pointers mới giải 3 bài.",
    instructions: ["Đọc đề", "Giải trong 35 phút"],
    timeboxMin: 35,
    difficulty: "medium",
    acceptance: ["AC trên LeetCode"],
    ...overrides,
  };
}

const idA = POOL[0]?.candidateId ?? "";
const idB = POOL[1]?.candidateId ?? "";
const valid = { date: "2026-12-07", tasks: [task(idA), task(idB)] };

describe("S3 validateDayPlan", () => {
  it("valid plan passes", () => {
    const result = validateDayPlan(valid, POOL, 2);
    expect(result.ok).toBe(true);
  });

  it("unknown candidateId is rejected", () => {
    const raw = { ...valid, tasks: [task(idA), task("lc:made-up-problem")] };
    expect(validateDayPlan(raw, POOL, 2)).toMatchObject({ ok: false, reason: "unknown_candidate" });
  });

  it("title over 80 chars is rejected, not truncated", () => {
    const raw = { ...valid, tasks: [task(idA, { title: "x".repeat(81) }), task(idB)] };
    expect(validateDayPlan(raw, POOL, 2)).toMatchObject({ ok: false, reason: "schema" });
  });

  it("why over 160 chars is rejected", () => {
    const raw = { ...valid, tasks: [task(idA, { why: "y".repeat(161) }), task(idB)] };
    expect(validateDayPlan(raw, POOL, 2)).toMatchObject({ ok: false, reason: "schema" });
  });

  it("wrong task count is rejected", () => {
    const raw = { ...valid, tasks: [task(idA)] };
    expect(validateDayPlan(raw, POOL, 2)).toMatchObject({ ok: false, reason: "task_count" });
  });

  it("duplicate candidate in one plan is rejected", () => {
    const raw = { ...valid, tasks: [task(idA), task(idA)] };
    expect(validateDayPlan(raw, POOL, 2)).toMatchObject({ ok: false, reason: "duplicate_candidate" });
  });

  it("pool has 30 unique leetcode candidates", () => {
    expect(new Set(POOL.map((c) => c.candidateId)).size).toBe(30);
    expect(POOL.every((c) => c.candidateId === `lc:${c.slug}`)).toBe(true);
  });
});
