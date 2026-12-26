import type { DisciplineRecord, Instant, StreakState, Unlock } from "@repo/core";
import { z } from "zod";
import { instant } from "../jobs/contract-state";
import type { ServiceClient } from "../store";

const Locks = z.object({
  contractId: z.string(),
  revision: z.number().int(),
  status: z.literal("active"),
  /** What the user typed when signing (EMG-11). */
  sentence: z.string(),
  /** Of the latest day (EMG-11). */
  tz: z.string(),
  streak: z.object({ current: z.number().int(), best: z.number().int() }),
  lockdowns: z.array(
    z.object({ kind: z.enum(["bankrupt", "voluntary"]), startsAt: instant, endsAt: instant }),
  ),
  unlocks: z.array(
    z.object({
      id: z.string(),
      status: z.enum(["pending", "granted", "expired"]),
      requestedAt: instant,
      eligibleAt: instant,
      grantedAt: instant.nullable(),
      expiresAt: instant.nullable(),
    }),
  ),
  /** Leisure minutes by day: of all devices, and as this device reported them. */
  usage: z.array(
    z.object({ date: z.string(), usedMin: z.number().int(), deviceMin: z.number().int() }),
  ),
});
export type LoadedLocks = Omit<z.output<typeof Locks>, "unlocks"> & { unlocks: Unlock[] };
/** `unlock` without an id is a new request. */
export type UnlockPatch = { unlock: Unlock; streak: StreakState; discipline: DisciplineRecord[] };

export type LockStore = {
  /** Null without an active contract. */
  loadLocks(userId: string, deviceId: string | null, since: Instant): Promise<LoadedLocks | null>;
  /** False if the contract changed since it was loaded. */
  saveUnlock(contractId: string, revision: number, patch: UnlockPatch): Promise<boolean>;
};

export function supabaseLockStore(db: ServiceClient): LockStore {
  return {
    async loadLocks(userId, deviceId, since) {
      const { data, error } = await db.rpc("load_locks", {
        p_user_id: userId,
        // The generated type does not know that the function takes null.
        p_device_id: deviceId as string,
        p_since: since,
      });
      if (error) throw error;
      return data === null ? null : Locks.parse(data);
    },
    async saveUnlock(contractId, revision, patch) {
      const { data, error } = await db.rpc("save_unlock", {
        p_contract_id: contractId,
        p_revision: revision,
        p_patch: patch,
      });
      if (error) throw error;
      return data;
    },
  };
}
