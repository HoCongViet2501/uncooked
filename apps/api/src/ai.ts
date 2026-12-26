import {
  aliasChapters,
  buildFeasibilityPrompt,
  buildGoalPrompt,
  buildOutlinePrompt,
  buildPlacementPrompt,
  buildPlanPrompt,
  buildRoadmapPrompt,
  createModelChain,
  FEASIBILITY_PROMPT_VERSION,
  type FeasibilityPromptInput,
  GOAL_PROMPT_VERSION,
  type GoalPromptInput,
  generateStructured,
  HoursEstimate,
  NormalizedGoal,
  nameCandidates,
  OUTLINE_PROMPT_VERSION,
  offerId,
  PLACEMENT_PROMPT_VERSION,
  PLAN_PROMPT_VERSION,
  type PlacementPromptInput,
  type PlanPromptInput,
  placementSchema,
  planSchema,
  planTexts,
  questionTexts,
  RawOutline,
  ROADMAP_PROMPT_VERSION,
  type RoadmapPromptInput,
  roadmapSchema,
  type StructuredRequest,
  sampleTopics,
} from "@repo/ai";
import {
  AI_DOCUMENT_BUDGET_MS,
  AI_DOCUMENT_TIMEOUT_MS,
  type AiMode,
  type Locale,
  PLANNER,
} from "@repo/config";
import type { Env } from "./env";

/** Lists may contain English terms; half of the fields must carry diacritics. */
const LIST_VIETNAMESE_SHARE = 0.5;

/** The AI calls of the API, bound to this worker's keys. */
export function createAi(env: Pick<Env, "GEMINI_API_KEY" | "OPENROUTER_API_KEY">) {
  function call<T>(
    req: Omit<StructuredRequest<T>, "chain" | "mode" | "onResult">,
    mode: AiMode = "interactive",
  ) {
    return generateStructured({
      ...req,
      chain: createModelChain(
        { gemini: env.GEMINI_API_KEY, openrouter: env.OPENROUTER_API_KEY },
        mode,
      ),
      mode,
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
    estimateHours: (input: FeasibilityPromptInput) =>
      call({
        ...buildFeasibilityPrompt(input),
        schema: HoursEstimate,
        locale: input.locale,
        promptVersion: FEASIBILITY_PROMPT_VERSION,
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
    /** One day of tasks (PLAN-10). The models see short ids; the answer has the real ones. */
    writePlan: async (input: PlanPromptInput) => {
      const offers = input.offers.map((o, i) => ({ ...o, id: offerId(i) }));
      const original = new Map(offers.map((o, i) => [o.id, input.offers[i]?.id ?? o.id]));
      const names = new Map(offers.map((o) => [o.id, o.title]));
      const result = await call(
        {
          ...buildPlanPrompt({ ...input, offers }),
          schema: planSchema({ ...input, offers }),
          locale: input.locale,
          languageFields: planTexts,
          vietnameseShare: LIST_VIETNAMESE_SHARE,
          promptVersion: PLAN_PROMPT_VERSION,
          budgetMs: PLANNER.AI_BUDGET_MS,
        },
        "batch",
      );
      const tasks = nameCandidates(result.value, names).tasks.map((t) => ({
        ...t,
        candidateId: original.get(t.candidateId) ?? t.candidateId,
      }));
      return { ...result, value: { tasks } };
    },
    /** Questions with the title of their topic instead of the model's short id. */
    writePlacement: async (
      input: Omit<PlacementPromptInput, "topics"> & {
        topics: { title: string; details: string[] }[];
      },
    ) => {
      const topics = sampleTopics(input.topics).map((t, i) => ({ ...t, id: `t${i + 1}` }));
      const title = new Map(topics.map((t) => [t.id, t.title]));
      const result = await call({
        ...buildPlacementPrompt({ ...input, topics }),
        schema: placementSchema(
          input.count,
          topics.map((t) => t.id),
        ),
        locale: input.locale,
        languageFields: questionTexts,
        vietnameseShare: LIST_VIETNAMESE_SHARE,
        promptVersion: PLACEMENT_PROMPT_VERSION,
        timeoutMs: AI_DOCUMENT_TIMEOUT_MS,
        budgetMs: AI_DOCUMENT_BUDGET_MS,
      });
      const value = result.value.questions.map(({ topicId, ...q }) => ({
        ...q,
        topic: title.get(topicId) ?? topicId,
      }));
      return { ...result, value };
    },
  };
}
