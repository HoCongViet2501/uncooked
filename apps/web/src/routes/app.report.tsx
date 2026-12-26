import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServices } from "../app/services";
import { useAuth } from "../auth/AuthProvider";
import { useI18n } from "../i18n/I18nProvider";
import { ErrorScreen } from "../pages/ErrorScreen";
import { ReportPage } from "../pages/ReportPage";

function WeeklyReports() {
  const { api } = useServices();
  const { signOut } = useAuth();
  const { t } = useI18n();
  const reports = useQuery({ queryKey: ["reports"], queryFn: () => api.getReports() });
  if (reports.data !== undefined) return <ReportPage reports={reports.data} />;
  if (reports.isError)
    return (
      <ErrorScreen
        onRetry={async () => {
          await reports.refetch();
        }}
        onSignOut={signOut}
      />
    );
  return <p className="text-neutral-500">{t("common.loading")}</p>;
}

export const Route = createFileRoute("/app/report")({ component: WeeklyReports });
