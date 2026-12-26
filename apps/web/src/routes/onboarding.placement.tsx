import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useServices } from "../app/services";
import { useAuth } from "../auth/AuthProvider";
import { withoutDraft } from "../auth/routing";
import { useI18n } from "../i18n/I18nProvider";
import { ApiError, type PlacementView } from "../lib/api";
import { ErrorScreen } from "../pages/ErrorScreen";
import { PlacementPage } from "../pages/PlacementPage";
import { pageOpen, stepPath } from "../pages/sourcesView";

function Placement() {
  const { api } = useServices();
  const { me, refreshMe, signOut } = useAuth();
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const draft = me?.onboarding;
  const ready = draft !== undefined && draft !== null && pageOpen(draft.step, Route.fullPath);
  const key = ["placement", draft?.contractId];
  const placement = useQuery({
    queryKey: key,
    queryFn: () => api.getPlacement(),
    enabled: ready,
    // The clock runs from when the answer arrived, so never start from an old cached one.
    staleTime: 0,
    gcTime: 0,
    // A refusal (4xx) does not change by asking again.
    retry: (count, error) => !(error instanceof ApiError) && count < 3,
  });

  /** After a failure the server may have moved on (expired, finished in another tab). */
  async function update(action: () => Promise<PlacementView>): Promise<void> {
    try {
      const next = await action();
      // A refetch still on its way would overwrite this newer answer.
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData(key, next);
    } catch (error) {
      // The step may have changed too (goal edited elsewhere): /me then leads to the right page.
      await Promise.all([refreshMe(), queryClient.invalidateQueries({ queryKey: key })]);
      throw error;
    }
  }

  if (!draft) return <Navigate to={withoutDraft(me)} replace />;
  if (!ready) return <Navigate to={stepPath(draft.step)} replace />;
  const view = placement.data;
  if (view === undefined && placement.isError)
    return (
      <ErrorScreen
        onRetry={async () => {
          await refreshMe();
          await placement.refetch();
        }}
        onSignOut={signOut}
      />
    );
  if (view === undefined) return <p className="p-6 text-neutral-500">{t("common.loading")}</p>;
  return (
    <PlacementPage
      view={view}
      receivedAt={placement.dataUpdatedAt}
      onStart={() => update(() => api.startPlacement())}
      onSubmit={async (body) => {
        await update(() => api.submitPlacement(body));
        await refreshMe();
      }}
    />
  );
}

export const Route = createFileRoute("/onboarding/placement")({ component: Placement });
