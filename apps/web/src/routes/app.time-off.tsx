import { createFileRoute } from "@tanstack/react-router";
import { useServices } from "../app/services";
import { useContractActions, WithContract } from "../app/useContract";
import { TimeOffPage } from "../pages/TimeOffPage";

function TimeOff() {
  const { api } = useServices();
  const { update } = useContractActions();
  return (
    <WithContract>
      {(view) => (
        <TimeOffPage
          view={view}
          onRest={(date) => update(() => api.requestRestDay(date))}
          onCancelRest={(id) => update(() => api.cancelRestDay(id))}
          onSick={() => update(() => api.takeSickDay())}
          onLock={(hours) => update(() => api.startLockdown(hours))}
        />
      )}
    </WithContract>
  );
}

export const Route = createFileRoute("/app/time-off")({ component: TimeOff });
