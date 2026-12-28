import { REPORT } from "@repo/config";
import { weeklyReport } from "@repo/voice";
import { Card } from "../components/ui/card";
import { useI18n } from "../i18n/I18nProvider";
import type { ReportView } from "../lib/api";
import { formatDateRange } from "../lib/dates";

/** REP-08: the last weeks. The server keeps numbers; the words are made here. */
export function ReportPage({ reports }: { reports: ReportView[] }) {
  const { t, locale } = useI18n();
  return (
    <main className="flex flex-col gap-4">
      <h1 className="font-semibold text-xl">{t("report.title")}</h1>
      {reports.length === 0 && <p>{t("report.none")}</p>}
      {reports.map((r) => (
        <Card key={r.from} className="flex flex-col gap-2">
          <h2 className="text-neutral-600 text-sm">{formatDateRange(locale, r.from, r.to)}</h2>
          <p>{weeklyReport(locale, r)}</p>
        </Card>
      ))}
      {reports.length === REPORT.HISTORY && (
        <p className="text-neutral-600 text-sm">{t("report.limit", { count: REPORT.HISTORY })}</p>
      )}
    </main>
  );
}
