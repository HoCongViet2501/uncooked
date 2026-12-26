import { createFileRoute } from "@tanstack/react-router";
import { useAuth } from "../auth/AuthProvider";
import { GatePage } from "../pages/GatePage";

function Gate() {
  const { session } = useAuth();
  return <GatePage signedIn={session != null} />;
}

export const Route = createFileRoute("/")({ component: Gate });
