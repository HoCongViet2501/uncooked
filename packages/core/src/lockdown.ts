import { RULES } from "@repo/config";
import { err, type Output, ok, type Result } from "./result";
import { addHours, inHalfOpen } from "./time";
import type { Instant, Lockdown } from "./types";

/** The lockdown in force at `now`; a voluntary lockdown wins over a bankrupt one (ENF-03). */
export function activeLockdown(lockdowns: Lockdown[], now: Instant): Lockdown | null {
  const active = lockdowns.filter((l) => inHalfOpen(now, l.startsAt, l.endsAt));
  return active.find((l) => l.kind === "voluntary") ?? active[0] ?? null;
}

/**
 * LOCK-01, 02, 04: a voluntary lockdown of whole hours in [LOCKDOWN_MIN_H, LOCKDOWN_MAX_H] starts
 * now. Allowed during a bankrupt lockdown (it is stricter), not during another voluntary one.
 */
export function startLockdown(
  lockdowns: Lockdown[],
  hours: number,
  now: Instant,
): Result<Output<Lockdown[]>, "INVALID_DURATION" | "ALREADY_LOCKED"> {
  if (!Number.isInteger(hours) || hours < RULES.LOCKDOWN_MIN_H || hours > RULES.LOCKDOWN_MAX_H)
    return err("INVALID_DURATION");
  if (activeLockdown(lockdowns, now)?.kind === "voluntary") return err("ALREADY_LOCKED");
  const endsAt = addHours(now, hours);
  return ok({
    state: [...lockdowns, { kind: "voluntary", startsAt: now, endsAt }],
    events: [{ type: "LOCKDOWN_STARTED", endsAt }],
  });
}

/** LOCK-03: a voluntary lockdown cannot be cancelled. */
export function cancelLockdown(): Result<never, "CANNOT_CANCEL"> {
  return err("CANNOT_CANCEL");
}
