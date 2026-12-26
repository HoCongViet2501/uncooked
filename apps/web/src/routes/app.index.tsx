import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServices } from "../app/services";
import { useAuth } from "../auth/AuthProvider";
import { useI18n } from "../i18n/I18nProvider";
import { BoardPage } from "../pages/BoardPage";
import { ErrorScreen } from "../pages/ErrorScreen";

/** Also carries the page over midnight, when the day and its tasks change. */
const REFRESH_MS = 60_000;

function Today() {
  const { api } = useServices();
  const { refreshMe, signOut } = useAuth();
  const { t } = useI18n();
  const board = useQuery({
    queryKey: ["board"],
    queryFn: () => api.getBoard(),
    refetchInterval: REFRESH_MS,
  });
  if (board.data === undefined && board.isError)
    return (
      <ErrorScreen
        onRetry={async () => {
          await refreshMe();
          await board.refetch();
        }}
        onSignOut={signOut}
      />
    );
  if (board.data === undefined) return <p className="text-neutral-500">{t("common.loading")}</p>;
  // The contract ended while the page was open.
  if (board.data === null) return <p>{t("task.error.NO_CONTRACT")}</p>;
  return (
    <BoardPage
      board={board.data}
      taskLink={(taskId, className, children) => (
        <Link to="/app/tasks/$taskId" params={{ taskId }} className={className}>
          {children}
        </Link>
      )}
    />
  );
}

export const Route = createFileRoute("/app/")({ component: Today });
