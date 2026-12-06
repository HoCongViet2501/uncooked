import { isBefore, toMillis } from "./time";
import type { DaySnapshot, Instant, Task } from "./types";

/**
 * Tasks that count toward quota(D) (rules-spec §4): date = D, not debt, a passing submission
 * with submitted_at < cutoff whose verdict arrived by `verdictBy`.
 * At settlement cutoff = T(D); during the day cutoff = verdictBy = now (ENF-08/09).
 */
export function countQuotaMet(
  day: DaySnapshot,
  tasks: Task[],
  cutoff: Instant,
  verdictBy: Instant,
): number {
  return tasks.filter(
    (t) =>
      t.date === day.date &&
      !t.isDebt &&
      t.submissions.some(
        (s) =>
          s.verdict === "pass" &&
          s.verdictAt !== null &&
          isBefore(s.submittedAt, cutoff) &&
          toMillis(s.verdictAt) <= toMillis(verdictBy),
      ),
  ).length;
}
