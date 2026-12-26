// Public API of @repo/ai: every LLM call goes through here (architecture rule 5).
export {
  AiUnavailableError,
  type Attempt,
  type ChainModel,
  generateStructured,
  looksVietnamese,
  type StructuredRequest,
  type StructuredResult,
} from "./generate";
export { type AiKeys, createModelChain } from "./models";
export {
  buildFeasibilityPrompt,
  FEASIBILITY_PROMPT_VERSION,
  type FeasibilityPromptInput,
  HoursEstimate,
} from "./prompts/feasibility";
export {
  buildGoalPrompt,
  GOAL_PROMPT_VERSION,
  type GoalPromptInput,
  NormalizedGoal,
} from "./prompts/goal";
export {
  buildImageGradePrompt,
  buildTaskQuizPrompt,
  buildTextGradePrompt,
  type Criterion,
  IMAGE_GRADE_PROMPT_VERSION,
  type ImageGrade,
  imageGradeSchema,
  TASK_QUIZ_PROMPT_VERSION,
  type TaskQuiz,
  type TaskQuizInput,
  TEXT_GRADE_PROMPT_VERSION,
  type TextGrade,
  taskQuizSchema,
  textGradeSchema,
} from "./prompts/grade";
export {
  buildOutlinePrompt,
  condensePages,
  documentLocale,
  OUTLINE_PROMPT_VERSION,
  type Outline,
  type OutlineChapter,
  RawOutline,
  toOutline,
} from "./prompts/outline";
export {
  buildPlacementPrompt,
  PLACEMENT_PROMPT_VERSION,
  type PlacementPromptInput,
  type PlacementQuiz,
  placementSchema,
  questionTexts,
  sampleTopics,
} from "./prompts/placement";
export {
  buildPlanPrompt,
  type DayPlan,
  nameCandidates,
  offerId,
  PLAN_PROMPT_VERSION,
  type PlannedTask,
  type PlanPromptInput,
  type PlanQuizItem,
  type PlanRules,
  planSchema,
  planTexts,
} from "./prompts/plan";
export {
  aliasChapters,
  buildRoadmapPrompt,
  ROADMAP_PROMPT_VERSION,
  type Roadmap,
  type RoadmapPhase,
  type RoadmapPromptInput,
  roadmapSchema,
} from "./prompts/roadmap";
