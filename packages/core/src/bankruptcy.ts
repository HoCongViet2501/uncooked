import { RULES } from "@repo/config";
import { openDebts, taskId } from "./debt";
import type { Output } from "./result";
import { closeSessions } from "./session";
import { addHours } from "./time";
import type { Instant, SettleState } from "./types";

export function bankruptcyThreshold(quotaRef: number): number {
  return RULES.BANKRUPTCY_MULTIPLIER * quotaRef;
}

/** BANK-01: at settlement, open debt ≥ threshold cancels all debt and locks [T, T + 48h). Null if below. */
export function applyBankruptcy(state: SettleState, at: Instant): Output<SettleState> | null {
  const debts = openDebts(state.tasks);
  if (debts.length < bankruptcyThreshold(state.day.quotaRef)) return null;
  const ids = new Set(debts.map(taskId));
  const lockdownEndsAt = addHours(at, RULES.BANKRUPTCY_LOCKDOWN_H);
  return {
    state: {
      ...state,
      tasks: state.tasks.map((t) =>
        t.id !== undefined && ids.has(t.id)
          ? { ...t, status: "cancelled", cancelReason: "bankrupt" }
          : t,
      ),
      ledger: [
        ...state.ledger,
        ...[...ids].map((id) => ({ taskId: id, delta: -1, reason: "bankrupt" as const, at })),
      ],
      lockdowns: [...state.lockdowns, { kind: "bankrupt", startsAt: at, endsAt: lockdownEndsAt }],
      sessions: closeSessions(state.sessions, ids, at),
      discipline: [...state.discipline, { kind: "bankruptcy", at }],
      streak: { ...state.streak, current: 0 },
    },
    events: [
      { type: "BANKRUPTCY", date: state.day.date, cancelledTaskIds: [...ids], lockdownEndsAt },
    ],
  };
}
