import { PLAYBOOKS } from "@repo/playbooks";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useServices } from "../app/services";
import { useAuth } from "../auth/AuthProvider";
import { Alert } from "../components/ui/notice";
import { useI18n } from "../i18n/I18nProvider";
import { PlaybookPicker } from "../pages/PlaybookPicker";
import { stepPath } from "../pages/sourcesView";

function Pick() {
  const { api } = useServices();
  const { me, refreshMe } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [failed, setFailed] = useState(false);
  return (
    <>
      <PlaybookPicker
        playbooks={PLAYBOOKS}
        current={me?.onboarding?.playbookSlug ?? null}
        onPick={async (slug) => {
          setFailed(false);
          try {
            const current = me?.onboarding;
            if (current?.playbookSlug === slug) await navigate({ to: stepPath(current.step) });
            else {
              await api.startOnboarding(slug);
              // The goal page reads the draft from /me, so load the new one first.
              await refreshMe();
              await navigate({ to: "/onboarding/goal" });
            }
          } catch {
            setFailed(true);
            // A failed start may still have removed the previous draft.
            await refreshMe();
          }
        }}
      />
      {failed && <Alert>{t("common.error")}</Alert>}
    </>
  );
}

export const Route = createFileRoute("/onboarding/")({ component: Pick });
