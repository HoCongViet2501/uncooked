import { RULES } from "@repo/config";
import { sessionLimitMin } from "./session";
import { toMillis } from "./time";
import type { Instant } from "./types";

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 24 * 60 * MS_PER_MINUTE;

/** What one contract holds of the last EXIT_FACTS_DAYS days. */
export type ExitWork = {
  signedAt: Instant;
  /** `active`: the task of the session is; only then does an open session still run (SESS-12). */
  sessions: { startedAt: Instant; endedAt: Instant | null; timeboxMin: number; active: boolean }[];
  passed: number;
  debts: number;
  streak: number;
};
export type ExitFacts = {
  days: number;
  minutes: number;
  passed: number;
  debts: number;
  streak: number;
};

/** OUT-01: the numbers of the last warning. */
export function exitFacts(work: ExitWork, now: Instant): ExitFacts {
  const until = toMillis(now);
  const since = until - RULES.EXIT_FACTS_DAYS * MS_PER_DAY;
  const worked = work.sessions.reduce((sum, s) => {
    const start = toMillis(s.startedAt);
    const lapse = s.active ? start + sessionLimitMin(s) * MS_PER_MINUTE : start;
    const end = s.endedAt === null ? lapse : toMillis(s.endedAt);
    return sum + Math.max(0, Math.min(end, until) - Math.max(start, since));
  }, 0);
  const age = Math.ceil((until - toMillis(work.signedAt)) / MS_PER_DAY);
  return {
    days: Math.min(RULES.EXIT_FACTS_DAYS, Math.max(1, age)),
    minutes: Math.floor(worked / MS_PER_MINUTE),
    passed: work.passed,
    debts: work.debts,
    streak: work.streak,
  };
}
