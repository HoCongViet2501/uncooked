import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useServices } from "../app/services";
import { useAuth } from "../auth/AuthProvider";
import { useI18n } from "../i18n/I18nProvider";
import { ApiError } from "../lib/api";
import { type SetupError, SetupForm } from "../pages/SetupForm";

const KNOWN: SetupError[] = ["AGE_NOT_CONFIRMED", "INVALID_TIMEZONE", "TZ_CHANGE_REQUIRES_REQUEST"];

function zoneList(extra: string[]): string[] {
  return [...new Set([...extra, "UTC", ...Intl.supportedValuesOf("timeZone")])].sort();
}

function Setup() {
  const { api } = useServices();
  const { me, refreshMe } = useAuth();
  const { locale, t } = useI18n();
  const [error, setError] = useState<SetupError | null>(null);
  if (me === undefined) return <p className="p-6 text-neutral-500">{t("common.loading")}</p>;
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const initial = me.profile.timezone === "UTC" ? browserZone : me.profile.timezone;
  return (
    <SetupForm
      initialTimezone={initial}
      zones={zoneList([initial])}
      error={error}
      onSave={async (values) => {
        setError(null);
        try {
          await api.saveProfile({ ...values, locale });
          await refreshMe();
        } catch (e) {
          const code = e instanceof ApiError ? KNOWN.find((k) => k === e.code) : undefined;
          setError(code ?? "INVALID_TIMEZONE");
        }
      }}
    />
  );
}

export const Route = createFileRoute("/setup")({ component: Setup });
