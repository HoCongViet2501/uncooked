import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useServices } from "../app/services";
import { useAuth } from "../auth/AuthProvider";
import { withoutDraft } from "../auth/routing";
import { useI18n } from "../i18n/I18nProvider";
import { ApiError, type SourcesView } from "../lib/api";
import { ErrorScreen } from "../pages/ErrorScreen";
import { SourcesPage } from "../pages/SourcesPage";

/** Supabase returns OAuth failures in the query string or the hash. */
const oauthFailed = () => /[?#&]error(_code)?=/.test(window.location.search + window.location.hash);

function Sources() {
  const { api, supabase, config } = useServices();
  const { me, session, refreshMe, signOut } = useAuth();
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const draft = me?.onboarding;
  const key = ["sources", draft?.contractId];
  const sources = useQuery({
    queryKey: key,
    queryFn: () => api.getSources(),
    enabled: draft?.goalConfirmed === true,
  });

  const show = (view: SourcesView) => queryClient.setQueryData(key, view);
  /** After a failure the server may still have changed (for example a stored material). */
  async function update(action: () => Promise<SourcesView>): Promise<void> {
    try {
      show(await action());
    } catch (error) {
      await queryClient.invalidateQueries({ queryKey: key });
      throw error;
    }
  }

  // Back from GitHub: the identity is on the session, so record the connection without a click.
  const view = sources.data;
  const linked = session?.user.identities?.some((i) => i.provider === "github") ?? false;
  const waiting =
    view?.needs.connections.includes("github") === true &&
    !view.connections.some((c) => c.provider === "github");
  const tried = useRef(false);
  useEffect(() => {
    if (!linked || !waiting || tried.current) return;
    tried.current = true;
    api
      .connectGithub()
      .then((next) => queryClient.setQueryData(["sources", draft?.contractId], next))
      // The button stays available for another try.
      .catch(() => undefined);
  }, [linked, waiting, api, queryClient, draft?.contractId]);

  if (!draft) return <Navigate to={withoutDraft(me)} replace />;
  if (!draft.goalConfirmed) return <Navigate to="/onboarding/goal" replace />;
  // A failed background refetch keeps the page (and a chosen file); only a first load can fail.
  if (view === undefined && sources.isError)
    return (
      <ErrorScreen
        onRetry={async () => {
          await refreshMe();
          await sources.refetch();
        }}
        onSignOut={signOut}
      />
    );
  if (view === undefined) return <p className="p-6 text-neutral-500">{t("common.loading")}</p>;

  return (
    <SourcesPage
      view={view}
      githubEnabled={config.authProviders.includes("github")}
      githubError={oauthFailed() ? "GITHUB_LINK_FAILED" : null}
      onLeetcodeStart={(username) => update(() => api.startLeetcode(username))}
      onLeetcodeVerify={() => update(() => api.verifyLeetcode())}
      onGithubConnect={async () => {
        try {
          show(await api.connectGithub());
        } catch (error) {
          if (!(error instanceof ApiError && error.code === "GITHUB_NOT_LINKED")) throw error;
          const { error: failed } = await supabase.auth.linkIdentity({
            provider: "github",
            options: { redirectTo: `${window.location.origin}/onboarding/sources` },
          });
          if (failed) throw new ApiError(0, "GITHUB_LINK_FAILED");
        }
      }}
      onRepoSave={(repo) => update(() => api.saveRepo(repo))}
      onUpload={({ file, title, domains }) =>
        update(async () => {
          const { materialId, upload } = await api.addMaterial({
            title,
            size: file.size,
            domains,
          });
          const { error } = await supabase.storage
            .from("materials")
            // storage-js sends the blob's own type, which some systems leave empty for PDFs.
            .uploadToSignedUrl(
              upload.path,
              upload.token,
              new Blob([file], { type: "application/pdf" }),
            );
          if (error) {
            await api.removeMaterial(materialId).catch(() => undefined);
            throw error;
          }
          return api.outlineMaterial(materialId);
        })
      }
      onOutline={(id) => update(() => api.outlineMaterial(id))}
      onRemove={(id) => update(() => api.removeMaterial(id))}
      onRoadmap={async () => {
        await update(() => api.buildRoadmap());
        await refreshMe();
      }}
    />
  );
}

export const Route = createFileRoute("/onboarding/sources")({ component: Sources });
