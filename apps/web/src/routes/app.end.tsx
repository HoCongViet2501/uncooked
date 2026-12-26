import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServices } from "../app/services";
import { useAuth } from "../auth/AuthProvider";
import { useI18n } from "../i18n/I18nProvider";
import { ApiError } from "../lib/api";
import { EndPage } from "../pages/EndPage";
import { ErrorScreen } from "../pages/ErrorScreen";

function EndContract() {
  const { api, extension } = useServices();
  const { refreshMe, signOut } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const facts = useQuery({ queryKey: ["exit"], queryFn: () => api.getExitFacts(), staleTime: 0 });

  if (facts.data)
    return (
      <EndPage
        facts={facts.data}
        contractLink={(className, children) => (
          <Link to="/app/contract" className={className}>
            {children}
          </Link>
        )}
        onEnd={async (phrase) => {
          try {
            await api.endContract(phrase);
          } catch (error) {
            // Over already: the answer to an earlier try was lost, or another tab ended it.
            if (!(error instanceof ApiError && error.code === "NO_CONTRACT")) throw error;
          }
          void extension.sync();
          // The record is the one page that is open without a contract (OUT-06).
          await navigate({ to: "/app/record" });
          for (const key of ["exit", "contract", "board", "record", "task", "unlock"])
            queryClient.removeQueries({ queryKey: [key], type: "inactive" });
          await queryClient.invalidateQueries({ queryKey: ["record"] });
          await refreshMe();
        }}
      />
    );
  if (facts.isError)
    return (
      <ErrorScreen
        onRetry={async () => {
          await facts.refetch();
        }}
        onSignOut={signOut}
      />
    );
  return (
    <p className="text-neutral-500">
      {t(facts.data === null ? "contract.none" : "common.loading")}
    </p>
  );
}

export const Route = createFileRoute("/app/end")({ component: EndContract });
