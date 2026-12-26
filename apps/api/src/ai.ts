import {
  aliasChapters,
  buildGoalPrompt,
  buildOutlinePrompt,
  buildRoadmapPrompt,
  createModelChain,
  GOAL_PROMPT_VERSION,
  type GoalPromptInput,
  generateStructured,
  NormalizedGoal,
  OUTLINE_PROMPT_VERSION,
  RawOutline,
  ROADMAP_PROMPT_VERSION,
  type RoadmapPromptInput,
  roadmapSchema,
  type StructuredRequest,
} from "@repo/ai";
import { AI_DOCUMENT_BUDGET_MS, AI_DOCUMENT_TIMEOUT_MS, type Locale } from "@repo/config";
import type { Env } from "./env";

/** Lists may contain English terms; half of the fields must carry diacritics. */
const LIST_VIETNAMESE_SHARE = 0.5;

/** The AI calls of the API, bound to this worker's keys. */
export function createAi(env: Pick<Env, "GEMINI_API_KEY" | "OPENROUTER_API_KEY">) {
  function call<T>(req: Omit<StructuredRequest<T>, "chain" | "mode" | "onResult">) {
    return generateStructured({
      ...req,
      chain: createModelChain({ gemini: env.GEMINI_API_KEY, openrouter: env.OPENROUTER_API_KEY }),
      mode: "interactive",
      onResult: (info) => console.info("ai", req.promptVersion, info),
    });
  }
  return {
    normalizeGoal: (input: GoalPromptInput) =>
      call({
        ...buildGoalPrompt(input),
        schema: NormalizedGoal,
        locale: input.locale,
        promptVersion: GOAL_PROMPT_VERSION,
      }),
    outlineMaterial: (input: { title: string; text: string; locale: Locale }) =>
      call({
        ...buildOutlinePrompt(input),
        schema: RawOutline,
        locale: input.locale,
        vietnameseShare: LIST_VIETNAMESE_SHARE,
        promptVersion: OUTLINE_PROMPT_VERSION,
        timeoutMs: AI_DOCUMENT_TIMEOUT_MS,
        budgetMs: AI_DOCUMENT_BUDGET_MS,
      }),
    planRoadmap: async (input: RoadmapPromptInput) => {
      const { chapters, restore } = aliasChapters(input.chapters);
      const result = await call({
        ...buildRoadmapPrompt({ ...input, chapters }),
        schema: roadmapSchema(
          input.totalWeeks,
          chapters.map((c) => c.id),
        ),
        locale: input.locale,
        vietnameseShare: LIST_VIETNAMESE_SHARE,
        promptVersion: ROADMAP_PROMPT_VERSION,
        timeoutMs: AI_DOCUMENT_TIMEOUT_MS,
        budgetMs: AI_DOCUMENT_BUDGET_MS,
      });
      return { ...result, value: restore(result.value) };
    },
  };
}
