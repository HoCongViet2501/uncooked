import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useServices } from "../app/services";
import { useAuth } from "../auth/AuthProvider";
import { withoutDraft } from "../auth/routing";
import { useI18n } from "../i18n/I18nProvider";
import { ApiError } from "../lib/api";
import { connectExtension } from "../lib/extension";
import { BlockingPage } from "../pages/BlockingPage";
import { ErrorScreen } from "../pages/ErrorScreen";
import { pageOpen, stepPath } from "../pages/sourcesView";

function Blocking() {
  const { api, config, extension } = useServices();
  const { me, refreshMe, signOut, session } = useAuth();
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const draft = me?.onboarding;
  const ready = draft !== undefined && draft !== null && pageOpen(draft.step, Route.fullPath);
  const key = ["blocking", draft?.contractId];
  const blocking = useQuery({
    queryKey: key,
    queryFn: () => api.getBlocking(),
    enabled: ready,
    // A refusal (4xx) does not change by asking again.
    retry: (count, error) => !(error instanceof ApiError) && count < 3,
  });

  if (!draft) return <Navigate to={withoutDraft(me)} replace />;
  if (!ready) return <Navigate to={stepPath(draft.step)} replace />;
  const view = blocking.data;
  if (view === undefined && blocking.isError)
    return (
      <ErrorScreen
        onRetry={async () => {
          await refreshMe();
          await blocking.refetch();
        }}
        onSignOut={signOut}
      />
    );
  if (view === undefined) return <p className="p-6 text-neutral-500">{t("common.loading")}</p>;
  return (
    <BlockingPage
      view={view}
      extensionUrl={config.extensionUrl}
      onSave={async (input) => {
        try {
          const next = await api.saveBlocking(input);
          await queryClient.cancelQueries({ queryKey: key });
          queryClient.setQueryData(key, next);
        } finally {
          // The step may have moved on, or back if another tab changed the draft.
          await refreshMe();
        }
      }}
      onCheck={async () => {
        try {
          const userId = session?.user.id;
          // The server believes what the extension itself reports (ONB-16).
          if (userId !== undefined) await connectExtension(extension, api.connectDevice, userId);
          await blocking.refetch({ throwOnError: true });
        } finally {
          await refreshMe();
        }
      }}
    />
  );
}

export const Route = createFileRoute("/onboarding/blocking")({ component: Blocking });
