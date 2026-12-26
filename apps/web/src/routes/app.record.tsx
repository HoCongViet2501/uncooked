import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServices } from "../app/services";
import { useAuth } from "../auth/AuthProvider";
import { useI18n } from "../i18n/I18nProvider";
import { ErrorScreen } from "../pages/ErrorScreen";
import { RecordPage } from "../pages/RecordPage";

function DebtsAndRecord() {
  const { api } = useServices();
  const { signOut } = useAuth();
  const { t } = useI18n();
  const record = useQuery({ queryKey: ["record"], queryFn: () => api.getRecord() });
  if (record.data !== undefined) return <RecordPage record={record.data} />;
  if (record.isError)
    return (
      <ErrorScreen
        onRetry={async () => {
          await record.refetch();
        }}
        onSignOut={signOut}
      />
    );
  return <p className="text-neutral-500">{t("common.loading")}</p>;
}

export const Route = createFileRoute("/app/record")({ component: DebtsAndRecord });
