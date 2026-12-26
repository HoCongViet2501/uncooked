import type { Locale } from "@repo/config";
import {
  addHours,
  type DayPlanState,
  dayBoard,
  type EnforcementSnapshot,
  effectiveTerms,
  type Instant,
  isBefore,
  snapshotDays,
} from "@repo/core";
import { appealContext } from "../work/context";
import { findTask, type LoadedWork } from "../work/state";
import type { LoadedLocks } from "./lock-store";

export type SyncAnswer = {
  /** The clock the extension goes by (EXT-04). */
  now: Instant;
  locale: Locale | null;
  snapshot: (EnforcementSnapshot & { usage: LoadedLocks["usage"] }) | null;
  /** What the blocked page shows of the work (EXT-09). */
  board: {
    next: { id: string; title: string; timeboxMin: number } | null;
    debts: number;
    done: number;
    quota: number;
  } | null;
};

/** Only what core reads: steps, session codes and verifiers of a task stay here. */
export function syncAnswer(work: LoadedWork, locks: LoadedLocks, now: Instant): SyncAnswer {
  const { base, changes } = work.setup.terms;
  const { blockMode, blacklist, whitelist, budgetMin } = effectiveTerms(base, changes, now);
  const day = work.days.find((d) => d.settledAt === null);
  const board =
    day === undefined ? null : dayBoard(work.state, day, () => null, appealContext(work, now), now);
  const settled = work.days.reduce<DayPlanState | null>(
    (a, d) => (d.settledAt !== null && (a === null || d.date > a.date) ? d : a),
    null,
  );
  const next = board?.next == null ? null : findTask(work.state, board.next);
  return {
    now,
    locale: work.locale,
    snapshot: {
      contractStatus: locks.status,
      days: snapshotDays(work.setup, work.days, now).map(
        ({ date, tz, startsAt, endsAt, windows, quota, quotaRef }) => ({
          date,
          tz,
          startsAt,
          endsAt,
          windows,
          quota,
          quotaRef,
        }),
      ),
      tasks: work.state.tasks.map((t) => ({
        ...(t.id === undefined ? {} : { id: t.id }),
        date: t.date,
        status: t.status,
        isDebt: t.isDebt,
        debtSince: t.debtSince,
        originTaskId: t.originTaskId,
        cancelReason: t.cancelReason,
        attempts: t.attempts,
        createdAt: t.createdAt,
        passedAt: t.passedAt,
        allowedDomains: t.allowedDomains,
        submissions: t.submissions,
        timeboxMin: t.timeboxMin,
        quizVersion: t.quizVersion,
      })),
      // Reminders look at the sessions of the window, which is no longer than a day (SIG-07).
      sessions: work.state.sessions.filter(
        (s) => s.endedAt === null || isBefore(addHours(now, -24), s.endedAt),
      ),
      lockdowns: locks.lockdowns,
      unlocks: locks.unlocks,
      usage: locks.usage,
      budgetMin,
      lists: { blockMode, blacklist, whitelist },
      settled:
        settled?.settledAt == null
          ? null
          : { date: settled.date, at: settled.settledAt, quota: settled.quota },
    },
    board:
      board === null || day === undefined
        ? null
        : {
            next:
              next === null
                ? null
                : { id: next.id, title: next.title, timeboxMin: next.timeboxMin },
            debts: board.debts,
            done: board.done,
            quota: day.quota,
          },
  };
}
