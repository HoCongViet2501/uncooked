import { describe, expect, it } from "vitest";
import { isAutomaticVerifier, Playbook, type PlaybookInput, VerifyMethod } from "./schema";

function sample(): PlaybookInput {
  return {
    slug: "sample",
    version: 1,
    role: "student",
    name: { vi: "Mẫu", en: "Sample" },
    goalTemplates: [
      {
        label: { vi: "Ôn thi", en: "Exam prep" },
        metric: { vi: "chương", en: "chapters" },
        example: { vi: "8/10", en: "8/10" },
      },
    ],
    connections: ["github"],
    acceptsMaterials: true,
    placement: { kind: "quiz", minutes: 10 },
    taskTypes: [
      {
        id: "write",
        description: "Explain a concept in your own words",
        source: "user_materials",
        verify: [
          { type: "ai_text", rubricId: "explain" },
          { type: "quiz", questions: 3, minCorrect: 2 },
        ],
        timeboxMin: [20, 45],
        allowedDomains: ["github.com"],
      },
      {
        id: "commit",
        description: "Commit notes",
        source: "github_repos",
        verify: [{ type: "github_commit" }, { type: "ai_image", rubricId: "explain" }],
        timeboxMin: [5, 90],
        allowedDomains: [],
      },
    ],
    rubrics: [
      {
        id: "explain",
        criteria: [
          { name: "accuracy", weight: 60, passHint: "Facts are right" },
          { name: "clarity", weight: 40, passHint: "Easy to follow" },
        ],
        passScore: 70,
      },
    ],
    effortModel: "About 1 hour per chapter",
    defaults: { tasksPerHour: 1 },
  };
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

type Mutate = (p: PlaybookInput) => void;
function rejects(mutate: Mutate): boolean {
  const p = clone(sample());
  mutate(p);
  return !Playbook.safeParse(p).success;
}
const task = (p: PlaybookInput, i = 0) => {
  const t = p.taskTypes[i];
  if (t === undefined) throw new Error("no task type");
  return t;
};
const rubric = (p: PlaybookInput) => {
  const r = p.rubrics[0];
  if (r === undefined) throw new Error("no rubric");
  return r;
};

describe("playbook schema", () => {
  it("accepts a valid playbook", () => {
    expect(Playbook.safeParse(sample()).success).toBe(true);
  });

  it("fills verifier defaults from config", () => {
    const parsed = Playbook.parse(sample());
    const [aiText, quiz] = parsed.taskTypes[0]?.verify ?? [];
    const [commit, image] = parsed.taskTypes[1]?.verify ?? [];
    expect(quiz).toMatchObject({ type: "quiz", secondsPerQuestion: 45 });
    expect(aiText).toMatchObject({ type: "ai_text", maxPasteChars: 40 });
    expect(commit).toMatchObject({ type: "github_commit", minChangedLines: 10 });
    expect(image).toMatchObject({ type: "ai_image", requireSessionCode: true });
  });

  it("rejects a timebox that is reversed or outside 5–90 minutes", () => {
    expect(
      rejects((p) => {
        task(p).timeboxMin = [45, 20];
      }),
    ).toBe(true);
    expect(
      rejects((p) => {
        task(p).timeboxMin = [3, 20];
      }),
    ).toBe(true);
    expect(
      rejects((p) => {
        task(p).timeboxMin = [20, 95];
      }),
    ).toBe(true);
  });

  it("rejects a quiz with minCorrect outside 1..questions or a question count outside 2–5", () => {
    const quiz = (q: object) => (p: PlaybookInput) => {
      task(p).verify = [
        { type: "ai_text", rubricId: "explain" },
        { type: "quiz", questions: 3, minCorrect: 2, ...q },
      ];
    };
    expect(rejects(quiz({ minCorrect: 0 }))).toBe(true);
    expect(rejects(quiz({ minCorrect: 4 }))).toBe(true);
    expect(rejects(quiz({ questions: 1, minCorrect: 1 }))).toBe(true);
    expect(rejects(quiz({ questions: 6 }))).toBe(true);
    expect(rejects(quiz({ minCorrect: 3 }))).toBe(false);
  });

  it("rejects rubric weights that do not add up to 100 and a pass score above 100", () => {
    expect(
      rejects((p) => {
        (rubric(p).criteria[0] as { weight: number }).weight = 50;
      }),
    ).toBe(true);
    expect(
      rejects((p) => {
        rubric(p).passScore = 101;
      }),
    ).toBe(true);
  });

  it("rejects duplicate task type ids, rubric ids and criterion names", () => {
    expect(
      rejects((p) => {
        task(p, 1).id = "write";
      }),
    ).toBe(true);
    expect(rejects((p) => void p.rubrics.push(clone(rubric(p))))).toBe(true);
    expect(
      rejects((p) => {
        (rubric(p).criteria[1] as { name: string }).name = "accuracy";
      }),
    ).toBe(true);
  });

  it("rejects a rubricId that does not exist", () => {
    expect(
      rejects((p) => {
        task(p).verify = [
          { type: "ai_text", rubricId: "nope" },
          { type: "quiz", questions: 3, minCorrect: 2 },
        ];
      }),
    ).toBe(true);
  });

  it("rejects domains with a scheme, a path or capitals", () => {
    for (const d of ["https://github.com", "github.com/notes", "GitHub.com", ""]) {
      expect(
        rejects((p) => {
          task(p).allowedDomains = [d];
        }),
      ).toBe(true);
    }
    expect(
      rejects((p) => {
        task(p).allowedDomains = ["colab.research.google.com"];
      }),
    ).toBe(false);
  });

  it("rejects zero tasks per hour", () => {
    expect(
      rejects((p) => {
        p.defaults.tasksPerHour = 0;
      }),
    ).toBe(true);
  });

  it("rejects verifiers that need a connection the playbook does not declare", () => {
    expect(
      rejects((p) => {
        p.connections = [];
      }),
    ).toBe(true); // github_commit without github
    expect(
      rejects((p) => {
        task(p).verify = [{ type: "leetcode_ac" }];
      }),
    ).toBe(true);
  });

  it("rejects a task type without a verifier that needs no AI", () => {
    expect(
      rejects((p) => {
        task(p).verify = [{ type: "ai_text", rubricId: "explain" }];
      }),
    ).toBe(true);
  });

  it("rejects an unknown source and a name without English", () => {
    expect(
      rejects((p) => {
        (task(p) as { source: string }).source = "reddit";
      }),
    ).toBe(true);
    expect(
      rejects((p) => {
        p.name = { vi: "Mẫu" } as PlaybookInput["name"];
      }),
    ).toBe(true);
  });
});

describe("isAutomaticVerifier", () => {
  it("is true for verifiers that need no AI and false for AI-graded ones", () => {
    const m = (v: unknown) => VerifyMethod.parse(v);
    expect(isAutomaticVerifier(m({ type: "quiz", questions: 3, minCorrect: 2 }))).toBe(true);
    expect(isAutomaticVerifier(m({ type: "leetcode_ac" }))).toBe(true);
    expect(isAutomaticVerifier(m({ type: "github_commit" }))).toBe(true);
    expect(isAutomaticVerifier(m({ type: "ai_text", rubricId: "x" }))).toBe(false);
    expect(isAutomaticVerifier(m({ type: "ai_image", rubricId: "x" }))).toBe(false);
  });
});
