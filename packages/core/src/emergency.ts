import { RULES } from "@repo/config";
import { openUnlock } from "./enforcement";
import { activeLockdown } from "./lockdown";
import { err, type Output, ok, type Result } from "./result";
import { streakOnEmergencyGranted } from "./streak";
import { addHours, addMinutes, isBefore } from "./time";
import type { CoreEvent, DisciplineRecord, Instant, Lockdown, StreakState, Unlock } from "./types";

export type EmergencyState = {
  unlocks: Unlock[];
  lockdowns: Lockdown[];
  streak: StreakState;
  discipline: DisciplineRecord[];
};

function confirmDeadline(u: Unlock): Instant {
  return addMinutes(u.eligibleAt, RULES.EMERGENCY_CONFIRM_WINDOW_MIN);
}

function stillPending(u: Unlock, now: Instant): boolean {
  return u.status === "pending" && isBefore(now, confirmDeadline(u));
}

function requireId(u: Unlock): string {
  if (u.id === undefined) throw new Error("Unlock has no id yet; insert it before using it");
  return u.id;
}

/** EMG-04: compare after NFC and whitespace normalisation; case and diacritics still count. */
function normalizeSentence(s: string): string {
  return s.normalize("NFC").trim().replace(/\s+/g, " ");
}

/** EMG-04, ONB-17: the typed commitment sentence matches the expected one. */
export const sameSentence = (typed: string, expected: string): boolean =>
  normalizeSentence(typed) === normalizeSentence(expected);

/** Unlocks granted within the rolling week (EMG-05, EMG-06). */
function recentGrants(unlocks: Unlock[], now: Instant): number {
  const since = addHours(now, -RULES.ROLLING_WINDOW_H);
  return unlocks.filter((u) => u.grantedAt !== null && isBefore(since, u.grantedAt)).length;
}

/** EMG-05..09, BANK-04: request an emergency unlock; it becomes confirmable after the wait. */
export function requestEmergency(
  state: EmergencyState,
  now: Instant,
): Result<Output<EmergencyState>, "LOCKDOWN_ACTIVE" | "REQUEST_PENDING" | "LIMIT_REACHED"> {
  if (activeLockdown(state.lockdowns, now) !== null) return err("LOCKDOWN_ACTIVE");
  if (state.unlocks.some((u) => stillPending(u, now))) return err("REQUEST_PENDING");
  if (recentGrants(state.unlocks, now) >= RULES.EMERGENCY_MAX_PER_7D) return err("LIMIT_REACHED");
  const eligibleAt = addMinutes(now, RULES.EMERGENCY_WAIT_MIN);
  return ok({
    state: {
      ...state,
      unlocks: [
        ...state.unlocks,
        { status: "pending", requestedAt: now, eligibleAt, grantedAt: null, expiresAt: null },
      ],
    },
    events: [{ type: "EMERGENCY_REQUESTED", eligibleAt }],
  });
}

/**
 * EMG-01..04, 09: confirm within [eligibleAt, eligibleAt + EMERGENCY_CONFIRM_WINDOW_MIN) with the
 * commitment sentence. A grant opens EMERGENCY_OPEN_MIN minutes, zeroes the streak (STREAK-06)
 * and is recorded. Lockdowns are checked again here.
 */
export function confirmEmergency(
  state: EmergencyState,
  unlockId: string,
  typed: string,
  expected: string,
  now: Instant,
): Result<
  Output<EmergencyState>,
  "NOT_FOUND" | "LOCKDOWN_ACTIVE" | "NOT_YET_ELIGIBLE" | "REQUEST_EXPIRED" | "SENTENCE_MISMATCH"
> {
  const unlock = state.unlocks.find((u) => u.id === unlockId && u.status === "pending");
  if (unlock === undefined) return err("NOT_FOUND");
  if (activeLockdown(state.lockdowns, now) !== null) return err("LOCKDOWN_ACTIVE");
  if (isBefore(now, unlock.eligibleAt)) return err("NOT_YET_ELIGIBLE");
  if (!isBefore(now, confirmDeadline(unlock))) return err("REQUEST_EXPIRED");
  if (!sameSentence(typed, expected)) return err("SENTENCE_MISMATCH");

  const expiresAt = addMinutes(now, RULES.EMERGENCY_OPEN_MIN);
  const streak = streakOnEmergencyGranted(state.streak);
  const events: CoreEvent[] = [{ type: "EMERGENCY_GRANTED", unlockId, expiresAt }];
  if (streak.current !== state.streak.current) {
    events.push({ type: "STREAK_CHANGED", from: state.streak.current, to: streak.current });
  }
  return ok({
    state: {
      ...state,
      unlocks: state.unlocks.map((u) =>
        u === unlock ? { ...u, status: "granted" as const, grantedAt: now, expiresAt } : u,
      ),
      streak,
      discipline: [...state.discipline, { kind: "emergency_unlock", at: now }],
    },
    events,
  });
}

/**
 * ENF-13, EMG-07: a pending request past its confirmation window expires silently; a grant past
 * expiresAt expires with EMERGENCY_EXPIRED. Idempotent.
 */
export function expireUnlocks(unlocks: Unlock[], now: Instant): Output<Unlock[]> {
  const events: CoreEvent[] = [];
  let changed = false;
  const state = unlocks.map((u) => {
    if (u.status === "pending" && !isBefore(now, confirmDeadline(u))) {
      changed = true;
      return { ...u, status: "expired" as const };
    }
    if (u.status === "granted" && u.expiresAt !== null && !isBefore(now, u.expiresAt)) {
      changed = true;
      events.push({ type: "EMERGENCY_EXPIRED", unlockId: requireId(u) });
      return { ...u, status: "expired" as const };
    }
    return u;
  });
  return { state: changed ? state : unlocks, events };
}

export type EmergencyView = {
  /** What a new request would be refused with now; null if it would be accepted. */
  blocked: Extract<ReturnType<typeof requestEmergency>, { ok: false }>["code"] | null;
  /** Unlocks left in the rolling week. */
  left: number;
  pending: { id: string; eligibleAt: Instant; confirmBy: Instant } | null;
  openUntil: Instant | null;
};

/** EMG-11: what the page shows; the same functions as the requests themselves. */
export function emergencyView(state: EmergencyState, now: Instant): EmergencyView {
  const request = requestEmergency(state, now);
  const pending = state.unlocks.find((u) => stillPending(u, now));
  return {
    blocked: request.ok ? null : request.code,
    left: Math.max(0, RULES.EMERGENCY_MAX_PER_7D - recentGrants(state.unlocks, now)),
    pending:
      pending === undefined
        ? null
        : {
            id: requireId(pending),
            eligibleAt: pending.eligibleAt,
            confirmBy: confirmDeadline(pending),
          },
    openUntil: openUnlock(state.unlocks, now)?.expiresAt ?? null,
  };
}
