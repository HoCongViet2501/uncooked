import { effectiveTerms, type Instant, weeklyReport } from "@repo/core";
import type { z } from "zod";
import { attempt, type WatchDeps } from "./attempt";
import { contractSetup } from "./contract-state";
import type { NewReport, ReportStore, WeekRow } from "./report-store";

/** REP-02 to REP-06: the numbers of one week, against the deadline in force. */
function reportOf(row: z.output<typeof WeekRow>, now: Instant): NewReport {
  const { base, changes } = contractSetup(row).terms;
  const { deadline } = effectiveTerms(base, changes, now);
  const { forecast, ...stats } = weeklyReport({ ...row, deadline });
  return { contractId: row.contractId, weekStart: stats.from, stats, forecast };
}

/** REP-01: a report for every contract whose Sunday is settled. All of them are stored in one call. */
export async function writeReports({
  reports,
  now,
  log,
}: Pick<WatchDeps, "now" | "log"> & { reports: ReportStore }): Promise<number> {
  const at = now();
  const ready: NewReport[] = [];
  for (const row of await reports.weekEnds(at))
    await attempt({ log }, { contractId: row.contractId, kind: "report" }, async () => {
      ready.push(reportOf(row, at));
      return 0;
    });
  return ready.length === 0 ? 0 : reports.save(ready);
}
