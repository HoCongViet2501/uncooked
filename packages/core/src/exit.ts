import { RULES } from "@repo/config";
import { sameSentence } from "./emergency";
import { err, type Output, ok, type Result } from "./result";
import { addHours, isBefore, toMillis } from "./time";
import type {
  ContractLife,
  CoreEvent,
  DaySnapshot,
  DisciplineRecord,
  Instant,
  Notification,
} from "./types";

const LAST_WARNING = "LAST_WARNING";
const MS_PER_MINUTE = 60_000;

export type HeartbeatInput = { lastHeartbeatAt: Instant | null; days: DaySnapshot[] };

/**
 * HB-01, HB-05: one heartbeat_gap violation when [last heartbeat, now) overlaps a single window by
 * at least HEARTBEAT_GAP_VIOLATION_MIN. Call it when a heartbeat arrives (before storing it) and
 * from the watchdog; both give the same key (the gap start), so the API stores it once.
 */
export function heartbeatGap(input: HeartbeatInput, now: Instant): CoreEvent[] {
  const last = input.lastHeartbeatAt;
  if (last === null) return [];
  const minOverlap = RULES.HEARTBEAT_GAP_VIOLATION_MIN * MS_PER_MINUTE;
  const hit = input.days.some((d) =>
    d.windows.some((w) => {
      const start = Math.max(toMillis(last), toMillis(w.startsAt));
      const end = Math.min(toMillis(now), toMillis(w.endsAt));
      return end - start >= minOverlap;
    }),
  );
  return hit ? [{ type: "VIOLATION", kind: "heartbeat_gap", key: last, gapStartedAt: last }] : [];
}

export type ExitState = { contract: ContractLife; discipline: DisciplineRecord[] };

/** Windows that ended by `now` and started after the last heartbeat (rules-spec §17). */
function missedWindows(days: DaySnapshot[], since: Instant, now: Instant): number {
  return days.reduce(
    (n, d) =>
      n + d.windows.filter((w) => isBefore(since, w.startsAt) && !isBefore(now, w.endsAt)).length,
    0,
  );
}

function abandon(state: ExitState, now: Instant, channel: "email" | "page"): Output<ExitState> {
  const warn = state.contract.lastWarningSentAt === null;
  const events: CoreEvent[] = [{ type: "CONTRACT_ABANDONED" }];
  if (warn) events.push({ type: "LAST_WARNING", channel });
  return {
    state: {
      contract: {
        ...state.contract,
        status: "abandoned",
        lastWarningSentAt: state.contract.lastWarningSentAt ?? now,
      },
      discipline: [...state.discipline, { kind: "abandoned", at: now }],
    },
    events,
  };
}

/**
 * HB-02..04, EXIT-03: an active contract with no heartbeat for ABANDON_GAP_H hours (counted from
 * signing if there was none) and at least ABANDON_MIN_MISSED_WINDOWS missed windows is abandoned,
 * with the one last warning by email. Rest and sick days have no windows, so they never count.
 */
export function checkAbandonment(
  state: ExitState,
  input: HeartbeatInput,
  now: Instant,
): Output<ExitState> {
  const { contract } = state;
  const since = input.lastHeartbeatAt ?? contract.signedAt;
  if (
    contract.status !== "active" ||
    contract.lastWarningSentAt !== null ||
    isBefore(now, addHours(since, RULES.ABANDON_GAP_H)) ||
    missedWindows(input.days, since, now) < RULES.ABANDON_MIN_MISSED_WINDOWS
  ) {
    return { state, events: [] };
  }
  return abandon(state, now, "email");
}

/** OUT-02, ACC-01: the typed phrase is one of `phrases`. Capitals do not matter: phones add them. */
export const isConfirmPhrase = (typed: string, phrases: string[]): boolean =>
  phrases.some((phrase) => sameSentence(typed.toLowerCase(), phrase));

/** EXIT-01: end the contract in the app (after the last-warning screen). */
export function terminateContract(
  state: ExitState,
  now: Instant,
): Result<Output<ExitState>, "NOT_ACTIVE"> {
  if (state.contract.status !== "active") return err("NOT_ACTIVE");
  return ok({
    state: {
      ...state,
      contract: {
        ...state.contract,
        status: "terminated",
        lastWarningSentAt: state.contract.lastWarningSentAt ?? now,
      },
    },
    events: [{ type: "CONTRACT_TERMINATED" }],
  });
}

export type UninstallInput = {
  tokenValid: boolean;
  /** When any other browser of the user last reached the server. */
  otherSeenAt: Instant | null;
};

/**
 * EXIT-02, EXIT-05: the uninstall page with a valid token abandons the contract; the page itself
 * is the last warning (no email). Not while another browser still works under it. The API finds
 * the token by its hash and voids it (OUT-04).
 */
export function exitViaUninstall(
  state: ExitState,
  { tokenValid, otherSeenAt }: UninstallInput,
  now: Instant,
): Output<ExitState> {
  if (!tokenValid || state.contract.status !== "active") return { state, events: [] };
  if (otherSeenAt !== null && isBefore(now, addHours(otherSeenAt, RULES.ABANDON_GAP_H)))
    return { state, events: [] };
  return abandon(state, now, "page");
}

/** EXIT-04: after the contract stops being active, only the last warning may go out. */
export function canSend(contract: ContractLife, kind: string): boolean {
  return contract.status === "active" || kind === LAST_WARNING;
}

/**
 * EXIT-04, EXIT-06: queue a notification unless the filter blocks it, a last warning is already
 * queued for this contract, or the same keyed signal is already queued.
 */
export function enqueueNotification(
  contract: ContractLife,
  outbox: Notification[],
  n: { kind: string; key: string | null },
  now: Instant,
): Notification[] {
  if (!canSend(contract, n.kind)) return outbox;
  if (n.kind === LAST_WARNING && outbox.some((o) => o.kind === LAST_WARNING)) return outbox;
  if (n.key !== null && outbox.some((o) => o.kind === n.kind && o.key === n.key)) return outbox;
  return [...outbox, { kind: n.kind, key: n.key, createdAt: now }];
}
