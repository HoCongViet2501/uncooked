import { applyChanges } from "./apply-changes";
import { attempt, type WatchDeps } from "./attempt";
import type { ReportStore } from "./report-store";
import { type EmailDeps, sendEmails } from "./send-emails";
import { watchSilent } from "./watchdog";
import { writeReports } from "./weekly-reports";

/**
 * The hourly cron: changes that took effect (JOB-01), contracts that went silent (JOB-03), the week
 * that ended (REP-01), then the mail that waits, also what the watchdog just added (OUT-07). `email` is null without an account.
 */
export async function runHourly(
  deps: WatchDeps & {
    reports: ReportStore;
    email: Pick<EmailDeps, "outbox" | "send"> | null;
  },
): Promise<void> {
  const now = deps.now();
  await attempt(deps, { kind: "apply-changes" }, async () => {
    const rows = await deps.store.dueChanges(now);
    for (const row of rows)
      await attempt(deps, { contractId: row.contractId, kind: "apply" }, () =>
        applyChanges(deps, row, now),
      );
    return rows.length;
  });
  await attempt(deps, { kind: "watchdog" }, async () => {
    await watchSilent(deps);
    return 0;
  });
  await attempt(deps, { kind: "reports" }, () => writeReports(deps));
  const { email, log } = deps;
  if (email !== null)
    await attempt(deps, { kind: "emails" }, () => sendEmails({ ...email, now: deps.now, log }));
}
