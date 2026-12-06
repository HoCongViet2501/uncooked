import { inHalfOpen } from "./time";
import type { Instant, Lockdown } from "./types";

/** The lockdown in force at `now`; a voluntary lockdown wins over a bankrupt one (ENF-03). */
export function activeLockdown(lockdowns: Lockdown[], now: Instant): Lockdown | null {
  const active = lockdowns.filter((l) => inHalfOpen(now, l.startsAt, l.endsAt));
  return active.find((l) => l.kind === "voluntary") ?? active[0] ?? null;
}
