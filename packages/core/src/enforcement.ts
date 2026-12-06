import { openDebts } from "./debt";
import { activeLockdown } from "./lockdown";
import { countQuotaMet } from "./quota-met";
import { err, type Output, ok, type Result } from "./result";
import { inHalfOpen, isBefore } from "./time";
import type {
  BlockMode,
  DaySnapshot,
  EnforcementStatus,
  Instant,
  Lockdown,
  Task,
  Unlock,
} from "./types";

export type EnforcementInput = {
  /** Snapshot of the day containing `now`; null inside a westward timezone gap (TZ-06, ENF-18). */
  today: DaySnapshot | null;
  tasks: Task[];
  lockdowns: Lockdown[];
  unlocks: Unlock[];
  /** Budget minutes used on `today` (stored per day, so a new day starts at 0). */
  budgetUsedMin: number;
  budgetMin: number;
};

function emergencyActive(unlocks: Unlock[], now: Instant): boolean {
  return unlocks.some(
    (u) =>
      u.status === "granted" &&
      u.grantedAt !== null &&
      u.expiresAt !== null &&
      inHalfOpen(now, u.grantedAt, u.expiresAt),
  );
}

/** First matching state in priority order (rules-spec §8). */
export function computeEnforcement(input: EnforcementInput, now: Instant): EnforcementStatus {
  const lockdown = activeLockdown(input.lockdowns, now);
  if (lockdown?.kind === "voluntary") return "LOCKDOWN_WHITELIST";
  if (lockdown?.kind === "bankrupt") return "LOCKDOWN_BANKRUPT";
  if (emergencyActive(input.unlocks, now)) return "EMERGENCY";
  const hasDebt = openDebts(input.tasks).length > 0;
  const { today } = input;
  const inWindow =
    today !== null &&
    today.quota > 0 &&
    today.windows.some((w) => inHalfOpen(now, w.startsAt, w.endsAt));
  if (!inWindow) return hasDebt ? "DEBT_LOCK" : "FREE";
  // ENF-20: debt inside a window keeps the window lock (and the whitelist in whitelist mode).
  if (hasDebt) return "WINDOW_LOCK";
  const quotaMet = countQuotaMet(today, input.tasks, now, now) >= today.quota;
  return quotaMet && input.budgetUsedMin < input.budgetMin ? "BUDGET" : "WINDOW_LOCK";
}

export type BlockPolicy =
  | { kind: "none" }
  | { kind: "blacklist"; block: string[]; allow: string[] }
  | { kind: "whitelist"; allow: string[] };

export type BlockContract = { blockMode: BlockMode; blacklist: string[]; whitelist: string[] };

/** blockPolicy (rules-spec §8): ALWAYS_ALLOW and the active session's allowedDomains are always open. */
export function blockPolicy(
  status: EnforcementStatus,
  contract: BlockContract,
  ctx: { alwaysAllow: string[]; sessionAllowed: string[] },
): BlockPolicy {
  const allow = [...new Set([...ctx.alwaysAllow, ...ctx.sessionAllowed])];
  const blacklist: BlockPolicy = { kind: "blacklist", block: contract.blacklist, allow };
  const whitelist: BlockPolicy = {
    kind: "whitelist",
    allow: [...new Set([...allow, ...contract.whitelist])],
  };
  switch (status) {
    case "FREE":
    case "EMERGENCY":
    case "BUDGET":
      return { kind: "none" };
    case "WINDOW_LOCK":
      return contract.blockMode === "whitelist" ? whitelist : blacklist;
    case "DEBT_LOCK":
    case "LOCKDOWN_BANKRUPT":
      return blacklist;
    case "LOCKDOWN_WHITELIST":
      return whitelist;
  }
}

function matchesDomain(hostname: string, domain: string): boolean {
  const host = hostname.toLowerCase();
  const d = domain.toLowerCase();
  return host === d || host.endsWith(`.${d}`);
}

/** Same decision the extension's DNR rules make, for tabs and checks outside DNR. */
export function isDomainBlocked(policy: BlockPolicy, hostname: string): boolean {
  if (policy.kind === "none") return false;
  if (policy.allow.some((d) => matchesDomain(hostname, d))) return false;
  if (policy.kind === "whitelist") return true;
  return policy.block.some((d) => matchesDomain(hostname, d));
}

/** ENF-19. */
export function validateBlocklist(
  input: BlockContract,
): Result<true, "BLACKLIST_REQUIRED" | "WHITELIST_REQUIRED" | "DOMAIN_CONFLICT"> {
  if (input.blacklist.length === 0) return err("BLACKLIST_REQUIRED");
  if (input.blockMode === "whitelist" && input.whitelist.length === 0)
    return err("WHITELIST_REQUIRED");
  const black = new Set(input.blacklist.map((d) => d.toLowerCase()));
  if (input.whitelist.some((d) => black.has(d.toLowerCase()))) return err("DOMAIN_CONFLICT");
  return ok(true);
}

/** ENF-12: one budget minute is used per minute in BUDGET on a blacklisted domain. */
export function tickBudget(
  status: EnforcementStatus,
  onBlacklistedDomain: boolean,
  usedMin: number,
): number {
  return status === "BUDGET" && onBlacklistedDomain ? usedMin + 1 : usedMin;
}

/** ENF-13: a granted unlock expires at expiresAt; idempotent. */
export function expireEmergency(unlock: Unlock, now: Instant): Output<Unlock> {
  if (unlock.status !== "granted" || unlock.expiresAt === null || isBefore(now, unlock.expiresAt)) {
    return { state: unlock, events: [] };
  }
  return {
    state: { ...unlock, status: "expired" },
    events: [{ type: "EMERGENCY_EXPIRED", unlockId: unlock.id }],
  };
}
