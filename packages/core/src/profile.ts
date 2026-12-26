import type { Locale } from "@repo/config";
import { IANAZone } from "luxon";
import { err, ok, type Result } from "./result";

export type Profile = {
  displayName: string | null;
  timezone: string;
  ageConfirmed: boolean;
  locale: Locale;
};
export type ProfilePatch = Partial<Profile>;

const ZONE_NAME = /^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/;

/**
 * PROF-02: an IANA zone name. Offsets ("+07:00", which Postgres reads with the opposite sign) and
 * names in the wrong letter case are refused; aliases of the same zone (Asia/Ho_Chi_Minh,
 * Asia/Saigon) are both fine.
 */
export function isValidTimezone(tz: string): boolean {
  if (!ZONE_NAME.test(tz) || !IANAZone.isValidZone(tz)) return false;
  try {
    const resolved = new Intl.DateTimeFormat("en-US", { timeZone: tz }).resolvedOptions().timeZone;
    return resolved === tz || resolved.toLowerCase() !== tz.toLowerCase();
  } catch {
    return false;
  }
}

/** PROF-01: the app is usable only after the 18+ confirmation. */
export function profileReady(profile: Profile): boolean {
  return profile.ageConfirmed;
}

/**
 * PROF-01, PROF-02 (rules-spec §18): the 18+ confirmation is required and permanent; the timezone
 * must be valid, and with an active contract a different zone must go through TZ-01.
 */
export function validateProfileUpdate(
  current: Profile,
  patch: ProfilePatch,
  ctx: { hasActiveContract: boolean },
): Result<Profile, "AGE_NOT_CONFIRMED" | "INVALID_TIMEZONE" | "TZ_CHANGE_REQUIRES_REQUEST"> {
  const next: Profile = { ...current, ...patch };
  if (!next.ageConfirmed || (current.ageConfirmed && patch.ageConfirmed === false)) {
    return err("AGE_NOT_CONFIRMED");
  }
  if (!isValidTimezone(next.timezone)) return err("INVALID_TIMEZONE");
  if (ctx.hasActiveContract && next.timezone !== current.timezone) {
    return err("TZ_CHANGE_REQUIRES_REQUEST");
  }
  return ok(next);
}
