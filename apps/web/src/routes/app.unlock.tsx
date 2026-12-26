import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { type ReactNode, useCallback } from "react";
import { useServices } from "../app/services";
import { useAuth } from "../auth/AuthProvider";
import { useI18n } from "../i18n/I18nProvider";
import type { UnlockView } from "../lib/api";
import { ErrorScreen } from "../pages/ErrorScreen";
import { UnlockPage } from "../pages/UnlockPage";

const KEY = ["unlock"];
const RETRY_MS = 5_000;

function EmergencyUnlock() {
  const { api, extension } = useServices();
  const { signOut, me } = useAuth();
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const unlock = useQuery({
    queryKey: KEY,
    queryFn: () => api.getUnlock(),
    // The clocks run from when the answer arrived, so never start from an old cached one.
    staleTime: 0,
    gcTime: 0,
    // The page asks when a wait is over. If that fails it asks again soon: there are only minutes
    // to confirm.
    refetchInterval: (q) => (q.state.status === "error" ? RETRY_MS : false),
    retry: false,
  });
  const onOver = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: KEY });
  }, [queryClient]);

  async function update(action: () => Promise<UnlockView | null>): Promise<void> {
    try {
      const next = await action();
      await queryClient.cancelQueries({ queryKey: KEY });
      queryClient.setQueryData(KEY, next);
      // The streak and the record changed too.
      for (const queryKey of [["board"], ["record"]])
        void queryClient.invalidateQueries({ queryKey });
      void extension.sync();
    } catch (error) {
      await queryClient.invalidateQueries({ queryKey: KEY });
      throw error;
    }
  }

  if (unlock.data === undefined)
    return unlock.isError ? (
      <ErrorScreen
        onRetry={async () => {
          await unlock.refetch();
        }}
        onSignOut={signOut}
      />
    ) : (
      <p className="text-neutral-500">{t("common.loading")}</p>
    );
  const boardLink = (className: string, children: ReactNode) => (
    <Link to="/app" className={className}>
      {children}
    </Link>
  );
  if (unlock.data === null) return <p>{t("unlock.none")}</p>;
  return (
    <UnlockPage
      view={unlock.data}
      receivedAt={unlock.dataUpdatedAt}
      timeZone={me?.profile.timezone ?? "UTC"}
      onRequest={() => update(() => api.requestUnlock())}
      onConfirm={(id, sentence) => update(() => api.confirmUnlock(id, sentence))}
      onOver={onOver}
      failed={unlock.isError}
      boardLink={boardLink}
    />
  );
}

export const Route = createFileRoute("/app/unlock")({ component: EmergencyUnlock });
