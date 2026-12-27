import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useServices } from "../app/services";
import { useAuth } from "../auth/AuthProvider";
import { useI18n } from "../i18n/I18nProvider";
import { ApiError } from "../lib/api";
import { AccountPage } from "../pages/AccountPage";

function Account() {
  const { api } = useServices();
  const { session, gone, forget } = useAuth();
  const { t } = useI18n();

  async function remove(phrase: string) {
    try {
      await api.deleteAccount(phrase);
    } catch (error) {
      // An earlier try whose answer was lost, or another tab. Nothing else proves it (ACC-03).
      if (!(error instanceof ApiError && error.code === "USER_GONE")) throw error;
    }
    await forget();
  }

  if (session === undefined) return <p className="p-6 text-neutral-500">{t("common.loading")}</p>;
  if (session === null && !gone) return <Navigate to="/login" replace />;
  return <AccountPage gone={gone} onDelete={remove} />;
}

export const Route = createFileRoute("/account")({ component: Account });
