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
  buildGoalPrompt,
  GOAL_PROMPT_VERSION,
  type GoalPromptInput,
  NormalizedGoal,
} from "./prompts/goal";
