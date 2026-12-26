import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useAuth } from "../auth/AuthProvider";
import { Button } from "../components/ui/button";
import { useI18n } from "../i18n/I18nProvider";
import type { ContractView } from "../lib/api";
import { ErrorScreen } from "../pages/ErrorScreen";
import { useServices } from "./services";

const KEY = ["contract"];

/** How the pages ask the server; whatever it refuses, they show what holds now (TERM-02). */
export function useContractActions() {
  const { extension } = useServices();
  const queryClient = useQueryClient();

  async function ask<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      await queryClient.invalidateQueries({ queryKey: KEY });
      throw error;
    }
  }

  /** After a write every page and the extension hear of it at once (TERM-09). */
  const update = (action: () => Promise<ContractView | null>): Promise<void> =>
    ask(async () => {
      const next = await action();
      await queryClient.cancelQueries({ queryKey: KEY });
      queryClient.setQueryData(KEY, next);
      for (const queryKey of [["board"], ["record"], ["task"], ["unlock"]])
        void queryClient.invalidateQueries({ queryKey });
      void extension.sync();
    });
  return { ask, update };
}

/** Loads the contract for one of its pages. */
export function WithContract({ children }: { children: (view: ContractView) => ReactNode }) {
  const { api } = useServices();
  const { signOut } = useAuth();
  const { t } = useI18n();
  const contract = useQuery({ queryKey: KEY, queryFn: () => api.getContract(), staleTime: 0 });
  if (contract.data !== undefined && contract.data !== null) return children(contract.data);
  if (contract.isError)
    return (
      <ErrorScreen
        onRetry={async () => {
          await contract.refetch();
        }}
        onSignOut={signOut}
      />
    );
  if (contract.data === undefined) return <p className="text-neutral-500">{t("common.loading")}</p>;
  return (
    <div className="flex flex-col items-start gap-3">
      <p>{t("contract.none")}</p>
      <Button variant="outline" onClick={() => void contract.refetch()}>
        {t("contract.again")}
      </Button>
    </div>
  );
}
