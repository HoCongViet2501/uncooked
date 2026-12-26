import { describe, expect, it } from "vitest";
import { SOLUTION_EXPLANATION } from "./leetcode";
import { sourceNeeds } from "./needs";
import { devAiOss } from "./playbooks/dev-ai-oss";
import { devLeetcode } from "./playbooks/dev-leetcode";
import { studentExam } from "./playbooks/student-exam";
import {
  definePlaybook,
  getPlaybook,
  getRubric,
  getTaskType,
  latestPlaybook,
  PLAYBOOKS,
} from "./registry";
import { isAutomaticVerifier, Playbook, type PlaybookInput, Rubric } from "./schema";

const PHASE_2 = ["codeforces_ac", "ai_audio"];

describe("MVP playbooks", () => {
  it("are dev-leetcode, dev-ai-oss and student-exam, version 1 each", () => {
    expect(PLAYBOOKS.map((p) => `${p.slug}@${p.version}`).sort()).toEqual([
      "dev-ai-oss@1",
      "dev-leetcode@1",
      "student-exam@1",
    ]);
  });

  it.each(PLAYBOOKS.map((p) => [p.slug, p] as const))("%s parses again unchanged", (_slug, p) => {
    expect(Playbook.parse(p)).toEqual(p);
  });

  it.each(PLAYBOOKS.map((p) => [p.slug, p] as const))(
    "%s: every task type has a verifier that is not AI-graded",
    (_slug, p) => {
      for (const t of p.taskTypes) expect(t.verify.some(isAutomaticVerifier)).toBe(true);
    },
  );

  it.each(PLAYBOOKS.map((p) => [p.slug, p] as const))(
    "%s: every referenced rubric exists and every rubric is used",
    (_slug, p) => {
      const used = p.taskTypes.flatMap((t) =>
        t.verify.flatMap((m) => ("rubricId" in m ? [m.rubricId] : [])),
      );
      expect(new Set(used)).toEqual(new Set(p.rubrics.map((r) => r.id)));
    },
  );

  it.each(PLAYBOOKS.map((p) => [p.slug, p] as const))(
    "%s: uses no Phase 2 verifier or connection",
    (_slug, p) => {
      const types = p.taskTypes.flatMap((t) => t.verify.map((m) => m.type));
      expect(types.filter((t) => PHASE_2.includes(t))).toEqual([]);
      expect(p.connections).not.toContain("codeforces");
    },
  );

  it("student-exam has rubrics for both ai_image and ai_text", () => {
    const exam = getPlaybook("student-exam", 1);
    const graded = exam?.taskTypes.flatMap((t) => t.verify.filter((m) => "rubricId" in m)) ?? [];
    expect(new Set(graded.map((m) => m.type))).toEqual(new Set(["ai_image", "ai_text"]));
  });

  it("the exported playbooks carry verifier defaults", () => {
    const solve = getPlaybook("dev-leetcode", 1)?.taskTypes.find((t) => t.id === "lc_solve");
    expect(solve?.verify[1]).toMatchObject({ type: "quiz", secondsPerQuestion: 45 });
  });
});

describe("registry", () => {
  it("finds a playbook by slug and version, and nothing for unknown ones", () => {
    expect(getPlaybook("dev-leetcode", 1)?.name.en).toBe("Algorithms / LeetCode");
    expect(getPlaybook("dev-leetcode", 2)).toBeUndefined();
    expect(getPlaybook("nope", 1)).toBeUndefined();
  });

  it("a task type id has one source everywhere", () => {
    for (const type of PLAYBOOKS.flatMap((p) => p.taskTypes))
      expect(getTaskType(type.id)?.source).toBe(type.source);
    expect(getTaskType("gone")).toBeUndefined();
  });

  it("latestPlaybook returns the highest version", () => {
    expect(latestPlaybook("student-exam")?.version).toBe(1);
    expect(latestPlaybook("nope")).toBeUndefined();
  });

  it("definePlaybook fails at import with the slug in the message", () => {
    const broken = { slug: "broken-one", version: 1 } as unknown as PlaybookInput;
    expect(() => definePlaybook(broken)).toThrow(/broken-one/);
  });
});

describe("sourceNeeds", () => {
  it("ONB-04: derives what step 3 must collect from the playbook", () => {
    expect(sourceNeeds(devLeetcode)).toEqual({
      connections: ["leetcode"],
      repo: false,
      materials: false,
    });
    expect(sourceNeeds(devAiOss)).toEqual({
      connections: ["github"],
      repo: true,
      materials: false,
    });
    expect(sourceNeeds(studentExam)).toEqual({ connections: [], repo: false, materials: true });
  });
});

describe("rubrics", () => {
  it("VER-05: a rubric id means the same everywhere, and every id can be found", () => {
    const all = PLAYBOOKS.flatMap((p) => p.rubrics);
    for (const rubric of all) expect(getRubric(rubric.id)).toEqual(rubric);
    const { method, rubric } = SOLUTION_EXPLANATION;
    expect(getRubric(method.rubricId)).toEqual(Rubric.parse(rubric)); // VER-10
  });
});
