import { AUTOMATIC_VERIFIERS, TASK_LIMITS, VERIFIER_DEFAULTS } from "@repo/config";
import { z } from "zod";

const RUBRIC_TOTAL_WEIGHT = 100;
const HOSTNAME =
  /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
export const Hostname = z.string().regex(HOSTNAME, "must be a lowercase hostname");
/** Ids that LLM output (GeneratedTask.taskType) and the DB refer to. */
const SNAKE_ID = z.string().regex(/^[a-z][a-z0-9_]*$/, "must be snake_case");

/** User-facing text in both supported languages (decisions 2026-12-22). */
export const LocalizedText = z.strictObject({ vi: z.string().min(1), en: z.string().min(1) });
export type LocalizedText = z.output<typeof LocalizedText>;

/** Candidate pools the task engine (M8) must provide. */
export const SourceId = z.enum([
  "leetcode_pool",
  "review_queue",
  "hf_models",
  "github_repos",
  "user_materials",
]);
export type SourceId = z.output<typeof SourceId>;

const Quiz = z
  .strictObject({
    type: z.literal("quiz"),
    questions: z
      .number()
      .int()
      .min(TASK_LIMITS.QUIZ_QUESTIONS_MIN)
      .max(TASK_LIMITS.QUIZ_QUESTIONS_MAX),
    /** Correct answers needed to pass (an integer, so 2 of 3 really means 2 of 3). */
    minCorrect: z.number().int().min(1),
    secondsPerQuestion: z
      .number()
      .int()
      .positive()
      .default(VERIFIER_DEFAULTS.QUIZ_SECONDS_PER_QUESTION),
  })
  .refine((q) => q.minCorrect <= q.questions, {
    message: "minCorrect cannot exceed questions",
    path: ["minCorrect"],
  });

export const VerifyMethod = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("leetcode_ac") }),
  z.strictObject({
    type: z.literal("github_commit"),
    pathGlob: z.string().optional(),
    minChangedLines: z
      .number()
      .int()
      .positive()
      .default(VERIFIER_DEFAULTS.GITHUB_MIN_CHANGED_LINES),
  }),
  z.strictObject({ type: z.literal("codeforces_ac") }), // Phase 2
  Quiz,
  z.strictObject({
    type: z.literal("ai_text"),
    rubricId: SNAKE_ID,
    minWords: z.number().int().positive().optional(),
    maxPasteChars: z
      .number()
      .int()
      .nonnegative()
      .default(VERIFIER_DEFAULTS.AI_TEXT_MAX_PASTE_CHARS),
  }),
  z.strictObject({
    type: z.literal("ai_image"),
    rubricId: SNAKE_ID,
    /** Hard gate before rubric grading (plan §12). */
    requireSessionCode: z.boolean().default(VERIFIER_DEFAULTS.AI_IMAGE_REQUIRE_SESSION_CODE),
  }),
  z.strictObject({ type: z.literal("ai_audio"), rubricId: SNAKE_ID, minSeconds: z.number() }), // Phase 2
]);
export type VerifyMethod = z.output<typeof VerifyMethod>;
export type VerifierType = VerifyMethod["type"];

/** A verifier that needs no AI judgement (decisions 2026-12-22). */
export function isAutomaticVerifier(method: { type: VerifierType }): boolean {
  return AUTOMATIC_VERIFIERS.includes(method.type);
}

export const TaskType = z.strictObject({
  id: SNAKE_ID,
  /** For the planner (English). */
  description: z.string().min(1),
  source: SourceId,
  /** Run in order; all must pass (ATT-04). */
  verify: z.array(VerifyMethod).min(1),
  timeboxMin: z
    .tuple([z.number().int(), z.number().int()])
    .refine(([a, b]) => TASK_LIMITS.TIMEBOX_MIN <= a && a <= b && b <= TASK_LIMITS.TIMEBOX_MAX, {
      message: `timeboxMin must be [a, b] with ${TASK_LIMITS.TIMEBOX_MIN} ≤ a ≤ b ≤ ${TASK_LIMITS.TIMEBOX_MAX}`,
    }),
  /** Domains open during a work session (ENF-16). */
  allowedDomains: z.array(Hostname),
});
export type TaskType = z.output<typeof TaskType>;

function duplicates(values: string[]): string[] {
  return values.filter((v, i) => values.indexOf(v) !== i);
}

export const Rubric = z
  .strictObject({
    id: SNAKE_ID,
    criteria: z
      .array(
        z.strictObject({
          name: SNAKE_ID,
          weight: z.number().int().positive(),
          /** For the grader (English). */
          passHint: z.string().min(1),
        }),
      )
      .min(1),
    passScore: z.number().gt(0).max(100),
  })
  .superRefine((rubric, ctx) => {
    const total = rubric.criteria.reduce((sum, c) => sum + c.weight, 0);
    if (total !== RUBRIC_TOTAL_WEIGHT) {
      ctx.addIssue({
        code: "custom",
        path: ["criteria"],
        message: `weights add up to ${total}, not ${RUBRIC_TOTAL_WEIGHT}`,
      });
    }
    for (const name of duplicates(rubric.criteria.map((c) => c.name))) {
      ctx.addIssue({ code: "custom", path: ["criteria"], message: `duplicate criterion ${name}` });
    }
  });
export type Rubric = z.output<typeof Rubric>;

const CONNECTION_FOR: Partial<Record<VerifierType, "leetcode" | "github" | "codeforces">> = {
  leetcode_ac: "leetcode",
  github_commit: "github",
  codeforces_ac: "codeforces",
};

export const Playbook = z
  .strictObject({
    slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    version: z.number().int().positive(),
    role: z.enum(["developer", "student", "language", "designer", "upskill", "reader"]),
    name: LocalizedText,
    goalTemplates: z
      .array(
        z.strictObject({ label: LocalizedText, metric: LocalizedText, example: LocalizedText }),
      )
      .min(1),
    connections: z.array(z.enum(["leetcode", "github", "codeforces"])).default([]),
    acceptsMaterials: z.boolean(),
    placement: z.strictObject({
      kind: z.enum(["quiz", "api_stats", "sample_task"]),
      minutes: z.number().int().positive(),
    }),
    taskTypes: z.array(TaskType).min(1),
    rubrics: z.array(Rubric),
    /** Hint for the AI feasibility estimate (English). */
    effortModel: z.string().min(1),
    defaults: z.strictObject({ tasksPerHour: z.number().positive() }),
  })
  .superRefine((p, ctx) => {
    const issue = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: "custom", path, message });
    for (const id of duplicates(p.taskTypes.map((t) => t.id))) {
      issue(["taskTypes"], `duplicate task type ${id}`);
    }
    const rubricIds = p.rubrics.map((r) => r.id);
    for (const id of duplicates(rubricIds)) issue(["rubrics"], `duplicate rubric ${id}`);
    if (p.placement.kind === "api_stats" && p.connections.length === 0) {
      issue(["placement"], "api_stats placement needs a connection");
    }
    p.taskTypes.forEach((t, i) => {
      const at = ["taskTypes", i];
      if (!t.verify.some(isAutomaticVerifier)) {
        issue([...at, "verify"], `task type ${t.id} needs a verifier that is not AI-graded`);
      }
      const types = t.verify.map((m) => m.type);
      if (types.includes("leetcode_ac") && !types.includes("quiz")) {
        issue([...at, "verify"], `task type ${t.id}: leetcode_ac must be followed by a quiz`);
      }
      if (t.source === "user_materials" && !p.acceptsMaterials) {
        issue(
          [...at, "source"],
          `task type ${t.id} uses user_materials but acceptsMaterials is false`,
        );
      }
      for (const m of t.verify) {
        if ("rubricId" in m && !rubricIds.includes(m.rubricId)) {
          issue([...at, "verify"], `task type ${t.id} uses unknown rubric ${m.rubricId}`);
        }
        const needed = CONNECTION_FOR[m.type];
        if (needed !== undefined && !p.connections.includes(needed)) {
          issue(["connections"], `${m.type} in task type ${t.id} needs the ${needed} connection`);
        }
      }
    });
  });

/** What a playbook file is written as (defaults may be left out). */
export type PlaybookInput = z.input<typeof Playbook>;
/** A parsed playbook with every default filled in. */
export type Playbook = z.output<typeof Playbook>;
