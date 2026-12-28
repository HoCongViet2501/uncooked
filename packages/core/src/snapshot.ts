import { EXTENSION } from "@repo/config";
import { dayAt } from "./days";
import { openDebts } from "./debt";
import {
  type BlockContract,
  type BlockPolicy,
  blockPolicy,
  computeEnforcement,
  isDomainBlocked,
  openUnlock,
} from "./enforcement";
import { activeLockdown } from "./lockdown";
import { type ContractSetup, coverNow } from "./plan";
import { dayToPlan, tooLate } from "./planner";
import { sessionAllowedDomains } from "./session";
import { addHours, inHalfOpen, isBefore } from "./time";
import type {
  ContractStatus,
  DayPlanState,
  DaySnapshot,
  EnforcementStatus,
  Instant,
  LocalDate,
  Lockdown,
  Session,
  SnapshotWindow,
  Task,
  Unlock,
} from "./types";

/** What the extension keeps to work out the lock by itself, also offline (EXT-04). */
export type EnforcementSnapshot = {
  contractStatus: ContractStatus;
  days: DaySnapshot[];
  tasks: Task[];
  sessions: Session[];
  lockdowns: Lockdown[];
  unlocks: Unlock[];
  /** Leisure minutes used, by day. */
  usage: { date: LocalDate; usedMin: number }[];
  budgetMin: number;
  lists: BlockContract;
  /** The day that was settled last. */
  settled: { date: LocalDate; at: Instant; quota: number } | null;
};

export type Enforcement = {
  status: EnforcementStatus;
  policy: BlockPolicy;
  /** The day `now` belongs to; null in a gap or past the known days. */
  date: LocalDate | null;
  /** When this status ends by itself; null if it does not (debt, or nothing is locked). */
  endsAt: Instant | null;
  usedMin: number;
};

/** End of the window `now` is in, together with those that follow without a break. */
function windowsEnd(windows: SnapshotWindow[], now: Instant): Instant | null {
  let end = windows.find((w) => inHalfOpen(now, w.startsAt, w.endsAt))?.endsAt ?? null;
  for (const w of windows) if (w.startsAt === end) end = w.endsAt;
  return end;
}

function statusEnd(
  status: EnforcementStatus,
  s: EnforcementSnapshot,
  today: DaySnapshot | null,
  now: Instant,
): Instant | null {
  switch (status) {
    case "LOCKDOWN_WHITELIST":
    case "LOCKDOWN_BANKRUPT":
      return activeLockdown(s.lockdowns, now)?.endsAt ?? null;
    case "EMERGENCY":
      return openUnlock(s.unlocks, now)?.expiresAt ?? null;
    case "WINDOW_LOCK":
      // Debt goes on locking after the window.
      if (openDebts(s.tasks).length > 0) return null;
      return windowsEnd(today?.windows ?? [], now);
    case "BUDGET":
      return windowsEnd(today?.windows ?? [], now);
    case "DEBT_LOCK":
    case "FREE":
      return null;
  }
}

/** Status and policy at `now` from a snapshot that may be old (EXT-04). */
export function enforceAt(
  snapshot: EnforcementSnapshot,
  alwaysAllow: string[],
  now: Instant,
): Enforcement {
  const today = dayAt(now, snapshot.days);
  const usedMin = snapshot.usage.find((u) => u.date === today?.date)?.usedMin ?? 0;
  const status = computeEnforcement({ ...snapshot, today, budgetUsedMin: usedMin }, now);
  const sessionAllowed = sessionAllowedDomains(snapshot, now);
  return {
    status,
    policy: blockPolicy(status, snapshot.lists, { alwaysAllow, sessionAllowed }),
    date: today?.date ?? null,
    endsAt: statusEnd(status, snapshot, today, now),
    usedMin,
  };
}

/**
 * The days of a snapshot: the open one and those that begin in the next hours (EXT-04). Windows
 * that got no tasks because the planner is late are left out (EXT-05). Only the server calls this,
 * so an old snapshot never opens a window by itself.
 */
export function snapshotDays(
  setup: ContractSetup,
  days: DayPlanState[],
  now: Instant,
): DaySnapshot[] {
  // A day without a row is not planned either: the one before it was not settled yet.
  const planned = new Set(
    days.filter((d) => d.plannedAt !== null || d.settledAt !== null).map((d) => d.date),
  );
  return coverNow(setup, days, addHours(now, EXTENSION.OFFLINE_HOURS))
    .filter((d) => isBefore(now, d.endsAt))
    .map((day) => {
      if (planned.has(day.date)) return day;
      const { quota, windows } = dayToPlan(day, now);
      return { ...day, quota, windows: windows.filter((w) => !tooLate(w.startsAt, now)) };
    });
}

export type OpenTab = {
  host: string;
  /** The tab in front, in the window in use. */
  watching: boolean;
  audible: boolean;
};

/** EXT-06: whether this minute is a leisure minute. */
export function leisureTab(tabs: OpenTab[], lists: BlockContract, alwaysAllow: string[]): boolean {
  const listed: BlockPolicy = { kind: "blacklist", block: lists.blacklist, allow: alwaysAllow };
  return tabs.some((t) => (t.watching || t.audible) && isDomainBlocked(listed, t.host));
}
