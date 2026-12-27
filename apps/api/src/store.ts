import type { Profile } from "@repo/core";
import type { Database } from "@repo/db";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { USER_GONE, type VerifyToken } from "./auth";
import { clearDerived } from "./placement-store";

/** Data access for profile routes; faked in unit tests (no network). */
export type ProfileStore = {
  getProfile(userId: string): Promise<Profile | null>;
  saveProfile(userId: string, profile: Profile): Promise<void>;
  hasActiveContract(userId: string): Promise<boolean>;
};

export type ServiceClient = SupabaseClient<Database>;

/** Service-role client: bypasses RLS, so it lives only in apps/api (CLAUDE.md rule 7). */
export function serviceClient(url: string, serviceRoleKey: string): ServiceClient {
  return createClient<Database>(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function supabaseProfileStore(db: ServiceClient): ProfileStore {
  return {
    async getProfile(userId) {
      const { data, error } = await db
        .from("profiles")
        .select("display_name, timezone, age_confirmed, locale")
        .eq("id", userId)
        .maybeSingle();
      if (error) throw error;
      if (data === null) return null;
      return {
        displayName: data.display_name,
        timezone: data.timezone,
        ageConfirmed: data.age_confirmed,
        locale: data.locale,
      };
    },
    async saveProfile(userId, profile) {
      const { error } = await db
        .from("profiles")
        .update({
          display_name: profile.displayName,
          timezone: profile.timezone,
          age_confirmed: profile.ageConfirmed,
          locale: profile.locale,
        })
        .eq("id", userId);
      if (error) throw error;
    },
    async hasActiveContract(userId) {
      const { count, error } = await db
        .from("contracts")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("status", "active");
      if (error) throw error;
      return (count ?? 0) > 0;
    },
  };
}

/** Resolves a user access token to the user id with Supabase Auth; null if invalid. */
export function supabaseTokenVerifier(db: ServiceClient): VerifyToken {
  return async (token) => {
    const { data, error } = await db.auth.getUser(token);
    if (error === null) return data.user.id;
    if (error.code === "user_not_found") return USER_GONE;
    // An outage is no refusal: a 401 would sign the web app out.
    const { status } = error;
    if (!status || status === 429 || status >= 500) throw error;
    return null;
  };
}

/**
 * A goal as stored on the draft contract, with the model and prompt that produced it (rule 5).
 * `confirmed` is false while it is only the AI's proposal (ONB-03).
 */
export type StoredGoal = {
  statement: string;
  metric: string;
  target: string;
  deadline: string;
  assumptions: string[];
  confirmed: boolean;
  source: { model: string; promptVersion: string };
};

export type Draft = {
  id: string;
  playbookSlug: string;
  playbookVersion: number;
  goal: StoredGoal | null;
};

/** Onboarding data on the user's single draft contract (M6a). */
export type OnboardingStore = {
  getDraft(userId: string): Promise<Draft | null>;
  /** Replaces any existing draft (its onboarding data cascades away). */
  startDraft(userId: string, playbookSlug: string, playbookVersion: number): Promise<Draft>;
  /**
   * Also removes the roadmap and the placement, built for the old goal (ONB-03, ONB-07). False if no draft row
   * matched (it was replaced or signed meanwhile).
   */
  saveGoal(userId: string, draftId: string, goal: StoredGoal): Promise<boolean>;
};

const StoredGoalSchema = z.object({
  statement: z.string(),
  metric: z.string(),
  target: z.string(),
  deadline: z.string(),
  assumptions: z.array(z.string()),
  // Goals saved before the review step count as proposals.
  confirmed: z.boolean().default(false),
  source: z.object({ model: z.string(), promptVersion: z.string() }),
});

/** contracts.goal is jsonb; parse it at the boundary (CLAUDE.md: Zod at every boundary). */
function storedGoal(value: unknown): StoredGoal | null {
  const parsed = StoredGoalSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Best effort: a leftover private file must not block the user (the daily job finds it, ACC-04). */
export async function removeFiles(db: ServiceClient, paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await db.storage.from("materials").remove(paths);
  if (error) console.warn("storage cleanup failed", { files: paths.length, reason: error.name });
}

export function supabaseOnboardingStore(db: ServiceClient): OnboardingStore {
  return {
    async getDraft(userId) {
      const { data, error } = await db
        .from("contracts")
        .select("id, playbook_slug, playbook_version, goal")
        .eq("user_id", userId)
        .eq("status", "draft")
        .maybeSingle();
      if (error) throw error;
      if (data === null) return null;
      return {
        id: data.id,
        playbookSlug: data.playbook_slug,
        playbookVersion: data.playbook_version,
        goal: storedGoal(data.goal),
      };
    },
    async startDraft(userId, playbookSlug, playbookVersion) {
      const files = await db
        .from("materials")
        .select("storage_path, contracts!inner(status)")
        .eq("user_id", userId)
        .eq("contracts.status", "draft");
      if (files.error) throw files.error;
      const removed = await db
        .from("contracts")
        .delete()
        .eq("user_id", userId)
        .eq("status", "draft");
      if (removed.error) throw removed.error;
      // Rows cascade with the draft, stored files do not.
      await removeFiles(
        db,
        files.data.map((f) => f.storage_path),
      );
      const { data, error } = await db
        .from("contracts")
        .insert({
          user_id: userId,
          playbook_slug: playbookSlug,
          playbook_version: playbookVersion,
          status: "draft",
        })
        .select("id")
        .single();
      if (error) throw error;
      return { id: data.id, playbookSlug, playbookVersion, goal: null };
    },
    async saveGoal(userId, draftId, goal) {
      // Before and after: a failed delete must not leave the new goal with the old roadmap
      // or placement, and anything saved in between was built for the old goal.
      const clear = () => clearDerived(db, userId, draftId, true);
      await clear();
      const { data, error } = await db
        .from("contracts")
        .update({ goal, deadline: goal.deadline })
        .eq("id", draftId)
        .eq("user_id", userId)
        .eq("status", "draft")
        .select("id");
      if (error) throw error;
      if (data.length === 0) return false;
      await clear();
      return true;
    },
  };
}
