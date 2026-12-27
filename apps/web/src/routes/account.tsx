import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useServices } from "../app/services";
import { useAuth } from "../auth/AuthProvider";
import { useI18n } from "../i18n/I18nProvider";
import { ApiError } from "../lib/api";
import { AccountPage } from "../pages/AccountPage";

function Account() {
  const { api, extension } = useServices();
  const { session, signOut } = useAuth();
  const { t } = useI18n();
  const [gone, setGone] = useState(false);
  /** An earlier try got no clear answer, so the account may be gone already (ACC-03). */
  const lost = useRef(false);

  async function remove(phrase: string) {
    try {
      await api.deleteAccount(phrase);
    } catch (error) {
      const refused = error instanceof ApiError && error.status === 401;
      if (refused && !lost.current) {
        // Nothing was deleted: this session is over. Signing in again leads back.
        await signOut();
        return;
      }
      if (!refused) {
        lost.current ||= !(error instanceof ApiError && error.status < 500);
        throw error;
      }
    }
    setGone(true);
    void extension.sync();
    await signOut();
  }

  if (session === undefined) return <p className="p-6 text-neutral-500">{t("common.loading")}</p>;
  // The page may lose the session before the user tries again: the profile was asked for meanwhile.
  if (session === null && !gone && !lost.current) return <Navigate to="/login" replace />;
  return <AccountPage gone={gone || session === null} onDelete={remove} />;
}

export const Route = createFileRoute("/account")({ component: Account });
