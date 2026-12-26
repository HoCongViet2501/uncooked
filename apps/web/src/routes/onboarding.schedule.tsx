import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useServices } from "../app/services";
import { useAuth } from "../auth/AuthProvider";
import { withoutDraft } from "../auth/routing";
import { useI18n } from "../i18n/I18nProvider";
import { ApiError, type ScheduleView } from "../lib/api";
import { ErrorScreen } from "../pages/ErrorScreen";
import { SchedulePage } from "../pages/SchedulePage";
import { pageOpen, stepPath } from "../pages/sourcesView";

function Schedule() {
  const { api } = useServices();
  const { me, refreshMe, signOut } = useAuth();
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const draft = me?.onboarding;
  const ready = draft !== undefined && draft !== null && pageOpen(draft.step, Route.fullPath);
  const key = ["schedule", draft?.contractId];
  const schedule = useQuery({
    queryKey: key,
    queryFn: () => api.getSchedule(),
    enabled: ready,
    // A refusal (4xx) does not change by asking again.
    retry: (count, error) => !(error instanceof ApiError) && count < 3,
  });

  /** Shows the answer of an action; after a failure the server may have moved on. */
  async function update(action: () => Promise<ScheduleView>): Promise<ScheduleView> {
    try {
      const next = await action();
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData(key, next);
      return next;
    } catch (error) {
      await Promise.all([refreshMe(), queryClient.invalidateQueries({ queryKey: key })]);
      throw error;
    }
  }

  if (!draft) return <Navigate to={withoutDraft(me)} replace />;
  if (!ready) return <Navigate to={stepPath(draft.step)} replace />;
  const view = schedule.data;
  if (view === undefined && schedule.isError)
    return (
      <ErrorScreen
        onRetry={async () => {
          await refreshMe();
          await schedule.refetch();
        }}
        onSignOut={signOut}
      />
    );
  if (view === undefined) return <p className="p-6 text-neutral-500">{t("common.loading")}</p>;
  return (
    <SchedulePage
      view={view}
      onSave={async (input) => {
        const saved = await update(() => api.saveSchedule(input));
        // The first save asks for the estimate; later ones reuse it (ONB-12).
        if (saved.estimate === null) await update(() => api.estimateHours());
        await refreshMe();
      }}
      onEstimate={async () => {
        await update(() => api.estimateHours());
        await refreshMe();
      }}
      onExtend={async (deadline) => {
        await update(() => api.extendDeadline(deadline));
        await refreshMe();
      }}
    />
  );
}

export const Route = createFileRoute("/onboarding/schedule")({ component: Schedule });
