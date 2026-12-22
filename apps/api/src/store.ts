import type { Profile } from "@repo/core";
import type { Database } from "@repo/db";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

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
export function supabaseTokenVerifier(
  db: ServiceClient,
): (token: string) => Promise<string | null> {
  return async (token) => {
    const { data, error } = await db.auth.getUser(token);
    return error || data.user === null ? null : data.user.id;
  };
}
