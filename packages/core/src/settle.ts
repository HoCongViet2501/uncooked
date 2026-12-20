import { RULES } from "@repo/config";
import { applyBankruptcy } from "./bankruptcy";
import { openDebts, taskId } from "./debt";
import { countQuotaMet } from "./quota-met";
import { err, type Output, ok, type Result } from "./result";
import { emergencyInDay, nextStreak } from "./streak";
import { addMinutes, isBefore } from "./time";
import type { Appeal, CoreEvent, Instant, LedgerEntry, SettleState, Task, Unlock } from "./types";

export type SettleInput = SettleState & { unlocks: Unlock[]; appeals: Appeal[] };

const UNFINISHED: Task["status"][] = ["scheduled", "active", "submitted"];

function ownsDay(task: Task, date: string): boolean {
  return task.date === date && !task.isDebt;
}

function awaitingVerdict(task: Task, cutoff: Instant): boolean {
  return (
    task.status === "submitted" &&
    task.submissions.some((s) => s.verdict === null && isBefore(s.submittedAt, cutoff))
  );
}

/**
 * SETTLE-06/07, APL-05: due at T(D); waits for pending verdicts and appeals sent before T(D), up to
 * T(D) + SETTLE_PENDING_GRACE_MIN.
 */
export function canSettle(input: SettleInput, now: Instant): boolean {
  const T = input.day.endsAt;
  if (isBefore(now, T)) return false;
  if (!isBefore(now, addMinutes(T, RULES.SETTLE_PENDING_GRACE_MIN))) return true;
  const pendingAppeal = input.appeals.some(
    (a) =>
      a.result === null &&
      !isBefore(a.requestedAt, input.day.startsAt) &&
      isBefore(a.requestedAt, T),
  );
  return (
    !pendingAppeal && !input.tasks.some((t) => ownsDay(t, input.day.date) && awaitingVerdict(t, T))
  );
}

/** Settle day D (rules-spec §4–§7). Idempotent: a settled day is returned unchanged (SETTLE-09). */
export function settleDay(
  input: SettleInput,
  now: Instant,
): Result<Output<SettleState>, "NOT_DUE" | "WAITING_FOR_VERDICT"> {
  const { day } = input;
  if (day.settledAt !== null) return ok({ state: input, events: [] });
  const T = day.endsAt;
  if (isBefore(now, T)) return err("NOT_DUE");
  if (!canSettle(input, now)) return err("WAITING_FOR_VERDICT");

  const events: CoreEvent[] = [];
  const graceEnd = addMinutes(T, RULES.SETTLE_PENDING_GRACE_MIN);
  const verdictBy = isBefore(now, graceEnd) ? now : graceEnd;
  const quotaMet = countQuotaMet(day, input.tasks, T, verdictBy) >= day.quota;

  const newLedger: LedgerEntry[] = [];
  const tasks = input.tasks.map((t) => {
    if (!ownsDay(t, day.date) || !UNFINISHED.includes(t.status)) return t;
    const id = taskId(t);
    newLedger.push({ taskId: id, delta: 1, reason: "unfinished", at: T });
    events.push({ type: "TASK_DEBTED", taskId: id, debtSince: day.date });
    return { ...t, isDebt: true, debtSince: day.date };
  });

  let state: SettleState = {
    day,
    tasks,
    ledger: [...input.ledger, ...newLedger],
    streak: input.streak,
    lockdowns: input.lockdowns,
    discipline: input.discipline,
    sessions: input.sessions,
  };
  const openDebtAfter = openDebts(tasks).length;
  const bankruptcy = applyBankruptcy(state, T);
  if (bankruptcy) {
    state = bankruptcy.state;
    events.push(...bankruptcy.events);
  }

  const streak = nextStreak({
    streak: input.streak,
    quota: day.quota,
    quotaMet,
    openDebtAfter,
    emergencyInDay: emergencyInDay(input.unlocks, day),
    bankrupt: bankruptcy !== null,
  });
  if (streak.current !== input.streak.current) {
    events.push({ type: "STREAK_CHANGED", from: input.streak.current, to: streak.current });
  }
  events.push({ type: "DAY_SETTLED", date: day.date, quotaMet, streakAfter: streak.current });

  return ok({
    state: {
      ...state,
      streak,
      day: { ...day, settledAt: now, quotaMet, streakAfter: streak.current },
    },
    events,
  });
}
