import { ONBOARDING_CALLS_PER_DAY } from "@repo/config";
import type { ServiceClient } from "./store";

/** ONB-18: how many AI calls a user has caused in onboarding today. */
export type AiCallStore = {
  /** Counts one more call on `day`. False, and nothing is counted, when the limit is reached. */
  take(userId: string, day: string): Promise<boolean>;
};
export type AiCallDeps = { aiCalls: AiCallStore; now: () => string };

/** Asked right before the call: two requests at once cannot both take the last one. */
export const mayCallAi = (deps: AiCallDeps, userId: string) =>
  deps.aiCalls.take(userId, deps.now().slice(0, 10));

export function supabaseAiCallStore(db: ServiceClient): AiCallStore {
  return {
    async take(userId, day) {
      const { data, error } = await db.rpc("take_ai_call", {
        p_user_id: userId,
        p_day: day,
        p_limit: ONBOARDING_CALLS_PER_DAY,
      });
      if (error) throw error;
      return data;
    },
  };
}
