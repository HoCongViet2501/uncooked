import { LEVELS } from "@repo/core";
import { z } from "zod";
import type { Provenance } from "./sources-store";
import type { ServiceClient } from "./store";

/** assessments.items: the whole test with its answers, so it never leaves the server (rule 6). */
const Items = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("quiz"),
    minutes: z.number(),
    questions: z.array(
      z.object({
        topic: z.string(),
        question: z.string(),
        options: z.array(z.string()),
        answer: z.number(),
      }),
    ),
  }),
  z.object({
    type: z.literal("leetcode"),
    minutes: z.number(),
    problem: z.object({ slug: z.string(), title: z.string() }),
  }),
]);
export type PlacementItems = z.output<typeof Items>;

const Outcome = z.object({ level: z.enum(LEVELS), weakAreas: z.array(z.string()) });
/** assessments.result: the level and weak areas (plan §7), and what they were based on. */
const StoredResult = z.union([
  Outcome.extend({ correct: z.number(), total: z.number() }),
  Outcome.extend({
    solvedInTime: z.boolean(),
    solved: z.object({ easy: z.number(), medium: z.number(), hard: z.number() }),
  }),
]);
export type StoredPlacementResult = z.output<typeof StoredResult>;

export type Placement = {
  id: string;
  startedAt: string;
  items: PlacementItems;
  result: StoredPlacementResult | null;
};

/** Onboarding step 4. Every query is scoped to the user (service role skips RLS). */
export type PlacementStore = {
  getPlacement(userId: string, draftId: string): Promise<Placement | null>;
  /** False if the draft already has a placement or is gone; `source` is null without AI. */
  createPlacement(
    userId: string,
    draftId: string,
    input: { items: PlacementItems; startedAt: string; source: Provenance | null },
  ): Promise<boolean>;
  deletePlacement(userId: string, draftId: string): Promise<void>;
  /** Removes a test without a result, for new questions; a finished one stays (ONB-07). */
  discardUnfinished(userId: string, placementId: string): Promise<void>;
  /** Writes the only result; false if there is one already or the placement is gone. */
  saveResult(userId: string, placementId: string, result: StoredPlacementResult): Promise<boolean>;
};

const KIND = "placement";
const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";

/** Removes what was built from the old goal or material (ONB-07), only while it is a draft. */
export async function clearDerived(
  db: ServiceClient,
  userId: string,
  draftId: string,
  roadmap: boolean,
): Promise<void> {
  const { error } = await db.rpc("clear_derived", {
    p_user_id: userId,
    p_contract_id: draftId,
    p_roadmap: roadmap,
  });
  if (error) throw error;
}

export function supabasePlacementStore(db: ServiceClient): PlacementStore {
  return {
    async getPlacement(userId, draftId) {
      const { data, error } = await db
        .from("assessments")
        .select("id, started_at, items, result")
        .eq("contract_id", draftId)
        .eq("user_id", userId)
        .eq("kind", KIND)
        .maybeSingle();
      if (error) throw error;
      if (data === null) return null;
      return {
        id: data.id,
        startedAt: new Date(data.started_at).toISOString(),
        items: Items.parse(data.items),
        result: data.result === null ? null : StoredResult.parse(data.result),
      };
    },
    async createPlacement(userId, draftId, input) {
      const { error } = await db.from("assessments").insert({
        contract_id: draftId,
        user_id: userId,
        kind: KIND,
        items: input.items,
        started_at: input.startedAt,
        model: input.source?.model ?? null,
        prompt_version: input.source?.promptVersion ?? null,
      });
      if (error?.code === UNIQUE_VIOLATION || error?.code === FOREIGN_KEY_VIOLATION) return false;
      if (error) throw error;
      return true;
    },
    deletePlacement: (userId, draftId) => clearDerived(db, userId, draftId, false),
    async discardUnfinished(userId, placementId) {
      const { error } = await db
        .from("assessments")
        .delete()
        .eq("id", placementId)
        .eq("user_id", userId)
        .is("result", null);
      if (error) throw error;
    },
    async saveResult(userId, placementId, result) {
      const { data, error } = await db
        .from("assessments")
        .update({ result })
        .eq("id", placementId)
        .eq("user_id", userId)
        .is("result", null)
        .select("id");
      if (error) throw error;
      return data.length > 0;
    },
  };
}
