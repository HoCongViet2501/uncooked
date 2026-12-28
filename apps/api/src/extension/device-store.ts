import { EXTENSION } from "@repo/config";
import type { Instant, LocalDate } from "@repo/core";
import type { ServiceClient } from "../store";

/** Browsers with the extension (rules-spec §22). Tokens come in hashed. */
export type DeviceStore = {
  /** Gives a known device of this user a new token, or adds a device. Returns its id (EXT-01). */
  connect(
    userId: string,
    deviceId: string | null,
    tokenHash: string,
    now: Instant,
  ): Promise<string>;
  /** Null for a token nobody has. Keeps when and how the device was seen (ONB-16). */
  seen(
    tokenHash: string,
    incognitoAllowed: boolean,
    now: Instant,
  ): Promise<{ id: string; userId: string } | null>;
  /** The minutes this device counted on a day so far (EXT-07). */
  recordBudget(deviceId: string, date: LocalDate, minutes: number): Promise<void>;
};

export function supabaseDeviceStore(db: ServiceClient): DeviceStore {
  return {
    async connect(userId, deviceId, tokenHash, now) {
      const { data, error } = await db.rpc("connect_device", {
        p_user_id: userId,
        // The generated type does not know that the function takes null.
        p_device_id: deviceId as string,
        p_token_hash: tokenHash,
        p_max: EXTENSION.MAX_DEVICES,
        p_now: now,
      });
      if (error) throw error;
      return data;
    },
    async seen(tokenHash, incognitoAllowed, now) {
      const { data, error } = await db
        .from("devices")
        .update({ incognito_allowed: incognitoAllowed, last_sync_at: now })
        .eq("token_hash", tokenHash)
        .select("id, user_id")
        .maybeSingle();
      if (error) throw error;
      return data === null ? null : { id: data.id, userId: data.user_id };
    },
    async recordBudget(deviceId, date, minutes) {
      const { error } = await db.rpc("record_budget", {
        p_device_id: deviceId,
        p_date: date,
        p_minutes: minutes,
      });
      if (error) throw error;
    },
  };
}
