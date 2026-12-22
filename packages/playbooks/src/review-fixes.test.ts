// Regression tests for the M3 review findings.
import { APPEALABLE_VERIFIERS, AUTOMATIC_VERIFIERS } from "@repo/config";
import { describe, expect, it } from "vitest";
import { definePlaybook, getPlaybook, PLAYBOOKS } from "./registry";
import { isAutomaticVerifier, Playbook, type PlaybookInput, VerifyMethod } from "./schema";

const base = (): PlaybookInput => ({
  slug: "probe",
  version: 1,
  role: "developer",
  name: { vi: "Thử", en: "Probe" },
  goalTemplates: [
    { label: { vi: "a", en: "a" }, metric: { vi: "b", en: "b" }, example: { vi: "c", en: "c" } },
  ],
  connections: ["leetcode"],
  acceptsMaterials: false,
  placement: { kind: "api_stats", minutes: 10 },
  taskTypes: [
    {
      id: "lc_solve",
      description: "Solve",
      source: "leetcode_pool",
      verify: [{ type: "leetcode_ac" }, { type: "quiz", questions: 3, minCorrect: 2 }],
      timeboxMin: [20, 45],
      allowedDomains: ["leetcode.com"],
    },
  ],
  rubrics: [],
  effortModel: "x",
  defaults: { tasksPerHour: 1.5 },
});
const ok = (p: unknown) => Playbook.safeParse(p).success;
const withTask = (over: object): PlaybookInput => {
  const p = base();
  p.taskTypes = [{ ...(p.taskTypes[0] as PlaybookInput["taskTypes"][number]), ...over }];
  return p;
};

describe("quiz pass rule", () => {
  it("a 3-question quiz passes with 2 correct (minCorrect), and minCorrect stays within 1..questions", () => {
    expect(ok(base())).toBe(true);
    for (const minCorrect of [0, 4, 1.5]) {
      expect(
        ok(
          withTask({
            verify: [{ type: "leetcode_ac" }, { type: "quiz", questions: 3, minCorrect }],
          }),
        ),
      ).toBe(false);
    }
    expect(
      ok(
        withTask({
          verify: [{ type: "leetcode_ac" }, { type: "quiz", questions: 3, passRatio: 0.67 }],
        }),
      ),
    ).toBe(false);
  });

  it("every 3-question quiz in the MVP playbooks passes with 2 correct", () => {
    const quizzes = PLAYBOOKS.flatMap((p) => p.taskTypes.flatMap((t) => t.verify)).filter(
      (m) => m.type === "quiz",
    );
    for (const q of quizzes.filter((q) => q.questions === 3)) expect(q.minCorrect).toBe(2);
  });
});

describe("cross-field checks", () => {
  it("leetcode_ac must come with a quiz (plan §12)", () => {
    expect(ok(withTask({ verify: [{ type: "leetcode_ac" }] }))).toBe(false);
  });

  it("user_materials needs acceptsMaterials; api_stats placement needs a connection", () => {
    const materials = withTask({
      source: "user_materials",
      verify: [{ type: "quiz", questions: 3, minCorrect: 2 }],
    });
    expect(ok(materials)).toBe(false);
    expect(ok({ ...materials, acceptsMaterials: true })).toBe(true);
    const noConnections = {
      ...withTask({ verify: [{ type: "quiz", questions: 3, minCorrect: 2 }] }),
      connections: [],
    };
    expect(ok(noConnections)).toBe(false);
    expect(ok({ ...noConnections, placement: { kind: "quiz", minutes: 10 } })).toBe(true);
  });
});

describe("identifiers and rubric values", () => {
  it("task type ids are snake_case", () => {
    for (const id of [" lc solve ", "LcSolve", "lc-solve", "1lc"])
      expect(ok(withTask({ id }))).toBe(false);
  });

  it("rubric ids and criterion names are snake_case, weights are integers, passScore is above 0", () => {
    const withRubric = (r: object) => ({
      ...withTask({
        verify: [
          { type: "ai_text", rubricId: "r" },
          { type: "quiz", questions: 3, minCorrect: 2 },
        ],
      }),
      connections: [],
      placement: { kind: "quiz", minutes: 10 },
      rubrics: [
        { id: "r", criteria: [{ name: "a_b", weight: 100, passHint: "x" }], passScore: 70, ...r },
      ],
    });
    expect(ok(withRubric({}))).toBe(true);
    expect(ok(withRubric({ passScore: 0 }))).toBe(false);
    expect(ok(withRubric({ criteria: [{ name: "A b", weight: 100, passHint: "x" }] }))).toBe(false);
    expect(
      ok(
        withRubric({
          criteria: [
            { name: "a", weight: 50.5, passHint: "x" },
            { name: "b", weight: 49.5, passHint: "x" },
          ],
        }),
      ),
    ).toBe(false);
  });

  it("unknown keys are rejected", () => {
    expect(ok({ ...base(), extraField: true })).toBe(false);
  });
});

describe("verifier classification", () => {
  it("every verifier type is in exactly one of AUTOMATIC_VERIFIERS and APPEALABLE_VERIFIERS", () => {
    const types = VerifyMethod.options.map((o) => o.shape.type.value);
    for (const t of types) {
      expect(
        [AUTOMATIC_VERIFIERS.includes(t), APPEALABLE_VERIFIERS.includes(t)].filter(Boolean),
      ).toHaveLength(1);
    }
    expect(isAutomaticVerifier({ type: "codeforces_ac" })).toBe(true);
    expect(isAutomaticVerifier({ type: "ai_audio" })).toBe(false);
  });
});

describe("published versions", () => {
  it("(slug, version) pairs are unique", () => {
    const keys = PLAYBOOKS.map((p) => `${p.slug}@${p.version}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("published playbooks are deeply frozen", () => {
    const p = getPlaybook("dev-leetcode", 1);
    expect(Object.isFrozen(p)).toBe(true);
    expect(Object.isFrozen(p?.taskTypes[0]?.timeboxMin)).toBe(true);
    expect(Object.isFrozen(p?.name)).toBe(true);
  });

  it.each(PLAYBOOKS.map((p) => [`${p.slug}@${p.version}`, p] as const))(
    "%s is unchanged (bump the version to change a published playbook)",
    (_key, p) => {
      expect(p).toMatchSnapshot();
    },
  );

  it("definePlaybook errors are readable and name the playbook", () => {
    expect(() => definePlaybook({ ...base(), slug: "bad-one", taskTypes: [] })).toThrow(
      /bad-one[\s\S]*taskTypes/,
    );
  });
});

describe("content decisions", () => {
  it("lc_review is AC plus a 2-question quiz needing both right; dev-leetcode runs 1.5 tasks per hour", () => {
    const leetcode = getPlaybook("dev-leetcode", 1);
    const review = leetcode?.taskTypes.find((t) => t.id === "lc_review");
    expect(review?.verify).toMatchObject([
      { type: "leetcode_ac" },
      { type: "quiz", questions: 2, minCorrect: 2 },
    ]);
    expect(leetcode?.defaults.tasksPerHour).toBe(1.5);
  });

  it("the handwritten rubric does not weight the session code (it is a hard gate)", () => {
    const rubric = getPlaybook("student-exam", 1)?.rubrics.find(
      (r) => r.id === "handwritten_solution",
    );
    expect(rubric?.criteria.map((c) => c.name)).toEqual([
      "correct_answer",
      "valid_steps",
      "legible",
    ]);
  });
});
