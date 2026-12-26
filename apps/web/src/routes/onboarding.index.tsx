import { PLAYBOOKS } from "@repo/playbooks";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useServices } from "../app/services";
import { useAuth } from "../auth/AuthProvider";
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
      {failed && (
        <p role="alert" className="mx-auto max-w-2xl px-6 text-sm text-red-700">
          {t("common.error")}
        </p>
      )}
    </>
  );
}

export const Route = createFileRoute("/onboarding/")({ component: Pick });
