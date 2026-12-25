import { PLAYBOOKS } from "@repo/playbooks";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServices } from "../app/services";
import { useAuth } from "../auth/AuthProvider";
import { PlaybookPicker } from "../pages/PlaybookPicker";

function Pick() {
  const { api } = useServices();
  const { me, refreshMe } = useAuth();
  const navigate = useNavigate();
  return (
    <PlaybookPicker
      playbooks={PLAYBOOKS}
      current={me?.onboarding?.playbookSlug ?? null}
      onPick={async (slug) => {
        if (me?.onboarding?.playbookSlug !== slug) await api.startOnboarding(slug);
        await refreshMe();
        await navigate({ to: "/onboarding/goal" });
      }}
    />
  );
}

export const Route = createFileRoute("/onboarding/")({ component: Pick });
