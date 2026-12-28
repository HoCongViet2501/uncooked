import { createFileRoute } from "@tanstack/react-router";
import { useServices } from "../app/services";
import { PrivacyPage } from "../pages/PrivacyPage";

function Privacy() {
  const { config } = useServices();
  return <PrivacyPage contactEmail={config.contactEmail} />;
}

export const Route = createFileRoute("/privacy")({ component: Privacy });
