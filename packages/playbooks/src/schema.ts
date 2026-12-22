import { AUTOMATIC_VERIFIERS, VERIFIER_DEFAULTS } from "@repo/config";
import { z } from "zod";

/** Bounds of a task's timebox; matches GeneratedTask.timeboxMin (plan §11). */
const TIMEBOX_MIN = 5;
const TIMEBOX_MAX = 90;
const RUBRIC_TOTAL_WEIGHT = 100;
const HOSTNAME =
  /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** User-facing text in both supported languages (decisions 2026-12-22). */
export const LocalizedText = z.object({ vi: z.string().min(1), en: z.string().min(1) });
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

export const VerifyMethod = z.discriminatedUnion("type", [
  z.object({ type: z.literal("leetcode_ac") }),
  z.object({
    type: z.literal("github_commit"),
    pathGlob: z.string().optional(),
    minChangedLines: z
      .number()
      .int()
      .positive()
      .default(VERIFIER_DEFAULTS.GITHUB_MIN_CHANGED_LINES),
  }),
  z.object({ type: z.literal("codeforces_ac") }), // Phase 2
  z.object({
    type: z.literal("quiz"),
    questions: z.number().int().min(2).max(5),
    passRatio: z.number().gt(0).max(1),
    secondsPerQuestion: z
      .number()
      .int()
      .positive()
      .default(VERIFIER_DEFAULTS.QUIZ_SECONDS_PER_QUESTION),
  }),
  z.object({
    type: z.literal("ai_text"),
    rubricId: z.string().min(1),
    minWords: z.number().int().positive().optional(),
    maxPasteChars: z
      .number()
      .int()
      .nonnegative()
      .default(VERIFIER_DEFAULTS.AI_TEXT_MAX_PASTE_CHARS),
  }),
  z.object({
    type: z.literal("ai_image"),
    rubricId: z.string().min(1),
    requireSessionCode: z.boolean().default(true),
  }),
  z.object({ type: z.literal("ai_audio"), rubricId: z.string().min(1), minSeconds: z.number() }), // Phase 2
]);
export type VerifyMethod = z.output<typeof VerifyMethod>;

/** A verifier that needs no AI judgement (decisions 2026-12-22). */
export function isAutomaticVerifier(method: VerifyMethod): boolean {
  return AUTOMATIC_VERIFIERS.includes(method.type);
}

export const TaskType = z.object({
  id: z.string().min(1),
  /** For the planner (English). */
  description: z.string().min(1),
  source: SourceId,
  /** Run in order; all must pass (ATT-04). */
  verify: z.array(VerifyMethod).min(1),
  timeboxMin: z
    .tuple([z.number().int(), z.number().int()])
    .refine(([a, b]) => TIMEBOX_MIN <= a && a <= b && b <= TIMEBOX_MAX, {
      message: `timeboxMin must be [a, b] with ${TIMEBOX_MIN} ≤ a ≤ b ≤ ${TIMEBOX_MAX}`,
    }),
  /** Domains open during a work session (ENF-16). */
  allowedDomains: z.array(z.string().regex(HOSTNAME, "must be a lowercase hostname")),
});
export type TaskType = z.output<typeof TaskType>;

function duplicates(values: string[]): string[] {
  return values.filter((v, i) => values.indexOf(v) !== i);
}

export const Rubric = z
  .object({
    id: z.string().min(1),
    criteria: z
      .array(
        z.object({
          name: z.string().min(1),
          weight: z.number().positive(),
          /** For the grader (English). */
          passHint: z.string().min(1),
        }),
      )
      .min(1),
    passScore: z.number().min(0).max(100),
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

const CONNECTION_FOR: Partial<Record<VerifyMethod["type"], "leetcode" | "github" | "codeforces">> =
  {
    leetcode_ac: "leetcode",
    github_commit: "github",
    codeforces_ac: "codeforces",
  };

export const Playbook = z
  .object({
    slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    version: z.number().int().positive(),
    role: z.enum(["developer", "student", "language", "designer", "upskill", "reader"]),
    name: LocalizedText,
    goalTemplates: z
      .array(z.object({ label: LocalizedText, metric: LocalizedText, example: LocalizedText }))
      .min(1),
    connections: z.array(z.enum(["leetcode", "github", "codeforces"])).default([]),
    acceptsMaterials: z.boolean(),
    placement: z.object({
      kind: z.enum(["quiz", "api_stats", "sample_task"]),
      minutes: z.number().int().positive(),
    }),
    taskTypes: z.array(TaskType).min(1),
    rubrics: z.array(Rubric),
    /** Hint for the AI feasibility estimate (English). */
    effortModel: z.string().min(1),
    defaults: z.object({ tasksPerHour: z.number().positive() }),
  })
  .superRefine((p, ctx) => {
    for (const id of duplicates(p.taskTypes.map((t) => t.id))) {
      ctx.addIssue({ code: "custom", path: ["taskTypes"], message: `duplicate task type ${id}` });
    }
    const rubricIds = p.rubrics.map((r) => r.id);
    for (const id of duplicates(rubricIds)) {
      ctx.addIssue({ code: "custom", path: ["rubrics"], message: `duplicate rubric ${id}` });
    }
    p.taskTypes.forEach((t, i) => {
      if (!t.verify.some(isAutomaticVerifier)) {
        ctx.addIssue({
          code: "custom",
          path: ["taskTypes", i, "verify"],
          message: `task type ${t.id} needs a verifier that is not AI-graded`,
        });
      }
      for (const m of t.verify) {
        if ("rubricId" in m && !rubricIds.includes(m.rubricId)) {
          ctx.addIssue({
            code: "custom",
            path: ["taskTypes", i, "verify"],
            message: `task type ${t.id} uses unknown rubric ${m.rubricId}`,
          });
        }
        const needed = CONNECTION_FOR[m.type];
        if (needed !== undefined && !p.connections.includes(needed)) {
          ctx.addIssue({
            code: "custom",
            path: ["connections"],
            message: `${m.type} in task type ${t.id} needs the ${needed} connection`,
          });
        }
      }
    });
  });

/** What a playbook file is written as (defaults may be left out). */
export type PlaybookInput = z.input<typeof Playbook>;
/** A parsed playbook with every default filled in. */
export type Playbook = z.output<typeof Playbook>;
