import { LOCALES, TASK_LIMITS } from "@repo/config";
import { describe, expect, it } from "vitest";
import { TEMPLATE_TASK_TYPES, templateTask } from "./task-templates";

describe("template tasks", () => {
  it.each(LOCALES)("are complete, short and cold in %s", (locale) => {
    expect(TEMPLATE_TASK_TYPES.length).toBeGreaterThan(0);
    for (const type of TEMPLATE_TASK_TYPES) {
      const task = templateTask(type, "x".repeat(200), 35, locale);
      expect(task).not.toBeNull();
      if (!task) continue;
      expect(task.title.length).toBeLessThanOrEqual(TASK_LIMITS.TITLE_CHARS);
      expect(task.why.length).toBeLessThanOrEqual(TASK_LIMITS.WHY_CHARS);
      expect(task.instructions.length).toBeLessThanOrEqual(TASK_LIMITS.INSTRUCTIONS_MAX);
      expect(task.acceptance.length).toBeGreaterThan(0);
      const all = [task.title, task.why, ...task.instructions, ...task.acceptance].join(" ");
      expect(all).not.toMatch(
        /!|\p{Extended_Pictographic}|giỏi|tốt lắm|cố lên|great|good job|well done/iu,
      );
      expect(all).toContain("35");
    }
  });

  it("names the candidate and refuses an unknown type", () => {
    expect(templateTask("lc_solve", "Two Sum", 35, "vi")?.title).toBe("Giải bài Two Sum");
    expect(templateTask("nap", "Two Sum", 35, "vi")).toBeNull();
  });
});
