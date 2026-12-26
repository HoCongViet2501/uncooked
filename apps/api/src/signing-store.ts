import {
  type BlockMode,
  buildBlocklist,
  type DayPlanState,
  type Instant,
  type SeenDevice,
} from "@repo/core";
import type { RoadmapWeek } from "./sources-store";
import type { ServiceClient } from "./store";

export type Blocklist = {
  blockMode: BlockMode;
  presets: string[];
  custom: string[];
  whitelist: string[];
};

/** The lists of a saved blocklist; null if there is none or it breaks a rule that came later. */
export function savedLists(blocklist: Blocklist | null) {
  // The app's own hosts were checked when it was saved.
  const lists = blocklist === null ? null : buildBlocklist(blocklist, []);
  return lists?.ok ? lists.value : null;
}

export type SignRequest = {
  /** What the signed summary was built from; the database refuses if any of it changed. */
  read: Blocklist & { deadline: string; windowIds: string[] };
  terms: {
    signedAt: Instant;
    level: string;
    sentence: string;
    tasksPerHour: number;
    budgetMin: number;
  };
  weeks: RoadmapWeek[];
  day: DayPlanState;
};

/** Onboarding steps 7 and 8. Every query is scoped to the user (service role skips RLS). */
export type SigningStore = {
  /** Null until step 7 is saved. */
  getBlocklist(userId: string, draftId: string): Promise<Blocklist | null>;
  /** False if the draft is gone or signed. */
  saveBlocklist(userId: string, draftId: string, input: Blocklist): Promise<boolean>;
  getDevices(userId: string): Promise<SeenDevice[]>;
  /** Activates the draft with its roadmap and first day; false if something changed meanwhile. */
  sign(userId: string, draftId: string, input: SignRequest): Promise<boolean>;
};

export function supabaseSigningStore(db: ServiceClient): SigningStore {
  return {
    async getBlocklist(userId, draftId) {
      const { data, error } = await db
        .from("blocklists")
        .select("presets, custom_domains, whitelist, contracts(block_mode)")
        .eq("contract_id", draftId)
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      const blockMode = data?.contracts?.block_mode ?? null;
      if (data === null || blockMode === null) return null;
      return {
        blockMode,
        presets: data.presets,
        custom: data.custom_domains,
        whitelist: data.whitelist,
      };
    },
    async saveBlocklist(userId, draftId, input) {
      const { data, error } = await db.rpc("save_blocklist", {
        p_user_id: userId,
        p_contract_id: draftId,
        p_block_mode: input.blockMode,
        p_presets: input.presets,
        p_custom: input.custom,
        p_whitelist: input.whitelist,
      });
      if (error) throw error;
      return data;
    },
    async getDevices(userId) {
      const { data, error } = await db
        .from("devices")
        .select("incognito_allowed, last_sync_at")
        .eq("user_id", userId)
        // The extension was removed from the others (OUT-04).
        .not("token_hash", "is", null);
      if (error) throw error;
      return data.map((d) => ({
        incognitoAllowed: d.incognito_allowed,
        lastSyncAt: d.last_sync_at,
      }));
    },
    async sign(userId, draftId, { read, terms, weeks, day }) {
      const { data, error } = await db.rpc("sign_contract", {
        p_user_id: userId,
        p_contract_id: draftId,
        p_read: read,
        p_terms: terms,
        p_weeks: weeks.map(({ weekIndex: _weekIndex, ...objectives }) => objectives),
        p_day: day,
      });
      if (error) throw error;
      return data;
    },
  };
}
