import { EXTENSION } from "@repo/config";
import type { Instant, LocalDate } from "@repo/core";
import { z } from "zod";
import { instant } from "../jobs/contract-state";
import type { ServiceClient } from "../store";

export type DeviceHashes = {
  tokenHash: string;
  /** Of the token that only the uninstall page takes (SIG-09). */
  uninstallHash: string;
};
export type SeenDevice = {
  id: string;
  userId: string;
  /** The latest heartbeat of any browser of this user before this one (SIG-06). */
  heartbeatBefore: Instant | null;
};

/** Browsers with the extension (rules-spec §22, §23). Tokens come in hashed. */
export type DeviceStore = {
  /** Gives a known device of this user new tokens, or adds a device. Returns its id (EXT-01). */
  connect(
    userId: string,
    deviceId: string | null,
    hashes: DeviceHashes,
    now: Instant,
  ): Promise<string>;
  /** Null for a token nobody has. Keeps when and how the device was seen (ONB-16). */
  seen(tokenHash: string, incognitoAllowed: boolean, now: Instant): Promise<SeenDevice | null>;
  /**
   * The heartbeat, with the gap that it ends if that is a violation (SIG-06, HB-05). Stored
   * together: once the heartbeat is there, nobody finds the gap again. A known gap stays as it is.
   */
  beat(deviceId: string, gapStartedAt: Instant | null, now: Instant): Promise<void>;
  /** The minutes this device counted on a day so far (EXT-07). */
  recordBudget(deviceId: string, date: LocalDate, minutes: number): Promise<void>;
};

const Seen = z.array(
  z
    .object({ device_id: z.string(), user_id: z.string(), heartbeat_before: instant.nullable() })
    .transform((r) => ({
      id: r.device_id,
      userId: r.user_id,
      heartbeatBefore: r.heartbeat_before,
    })),
);

export function supabaseDeviceStore(db: ServiceClient): DeviceStore {
  return {
    async connect(userId, deviceId, { tokenHash, uninstallHash }, now) {
      const { data, error } = await db.rpc("connect_device", {
        p_user_id: userId,
        // The generated type does not know that the function takes null.
        p_device_id: deviceId as string,
        p_token_hash: tokenHash,
        p_uninstall_hash: uninstallHash,
        p_max: EXTENSION.MAX_DEVICES,
        p_now: now,
      });
      if (error) throw error;
      return data;
    },
    async seen(tokenHash, incognitoAllowed, now) {
      const { data, error } = await db.rpc("device_seen", {
        p_token_hash: tokenHash,
        p_incognito: incognitoAllowed,
        p_now: now,
      });
      if (error) throw error;
      return Seen.parse(data)[0] ?? null;
    },
    async beat(deviceId, gapStartedAt, now) {
      const { error } = await db.rpc("device_beat", {
        p_device_id: deviceId,
        // The generated type does not know that the function takes null.
        p_gap_started_at: gapStartedAt as string,
        p_now: now,
      });
      if (error) throw error;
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
