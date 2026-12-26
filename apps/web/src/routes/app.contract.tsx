import { createFileRoute } from "@tanstack/react-router";
import { useServices } from "../app/services";
import { useContractActions, WithContract } from "../app/useContract";
import { ContractPage } from "../pages/ContractPage";

function SignedContract() {
  const { api } = useServices();
  const { ask, update } = useContractActions();
  return (
    <WithContract>
      {(view) => (
        <ContractPage
          view={view}
          onPreview={(input) => ask(() => api.previewEdit(input))}
          onSend={(input) => update(() => api.sendEdit(input))}
          onCancel={(id) => update(() => api.cancelChange(id))}
          onSaveProtected={(version, blocks) => update(() => api.saveProtected(version, blocks))}
        />
      )}
    </WithContract>
  );
}

export const Route = createFileRoute("/app/contract")({ component: SignedContract });
