import { createFileRoute, Link } from "@tanstack/react-router";
import { useServices } from "../app/services";
import { useContractActions, WithContract } from "../app/useContract";
import { useI18n } from "../i18n/I18nProvider";
import { ContractPage } from "../pages/ContractPage";

function SignedContract() {
  const { api } = useServices();
  const { ask, update } = useContractActions();
  const { t } = useI18n();
  return (
    <>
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
      {/* Also when the terms cannot be loaded: giving up is always possible (OUT-02). */}
      <Link
        to="/app/end"
        className="self-start text-muted text-sm underline underline-offset-4 hover:text-ink"
      >
        {t("end.title")}
      </Link>
    </>
  );
}

export const Route = createFileRoute("/app/contract")({ component: SignedContract });
