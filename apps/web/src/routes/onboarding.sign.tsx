import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useServices } from "../app/services";
import { useAuth } from "../auth/AuthProvider";
import { withoutDraft } from "../auth/routing";
import { useI18n } from "../i18n/I18nProvider";
import { ApiError } from "../lib/api";
import { ErrorScreen } from "../pages/ErrorScreen";
import { SignPage } from "../pages/SignPage";
import { pageOpen, stepPath } from "../pages/sourcesView";

function Sign() {
  const { api } = useServices();
  const { me, refreshMe, signOut } = useAuth();
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const draft = me?.onboarding;
  const ready = draft !== undefined && draft !== null && pageOpen(draft.step, Route.fullPath);
  const key = ["sign", draft?.contractId];
  const sign = useQuery({
    queryKey: key,
    queryFn: () => api.getSummary(),
    enabled: ready,
    // Earlier pages change the terms, so never show an old summary first.
    gcTime: 0,
    // A refusal (4xx) does not change by asking again.
    retry: (count, error) => !(error instanceof ApiError) && count < 3,
  });

  if (!draft) return <Navigate to={withoutDraft(me)} replace />;
  if (!ready) return <Navigate to={stepPath(draft.step)} replace />;
  const view = sign.data;
  if (view === undefined && sign.isError)
    return (
      <ErrorScreen
        onRetry={async () => {
          await refreshMe();
          await sign.refetch();
        }}
        onSignOut={signOut}
      />
    );
  if (view === undefined) return <p className="p-6 text-neutral-500">{t("common.loading")}</p>;
  return (
    <SignPage
      view={view}
      onSign={async (sentence) => {
        try {
          await api.sign(view.version, sentence);
        } catch (error) {
          // Show the terms as they are now; an earlier step may be open again.
          await queryClient.invalidateQueries({ queryKey: key });
          throw error;
        } finally {
          // With an active contract the router leaves onboarding.
          await refreshMe();
        }
      }}
    />
  );
}

export const Route = createFileRoute("/onboarding/sign")({ component: Sign });
