import { checkTimezoneMismatch } from "@repo/core";
import { useState } from "react";
import { useAuth } from "../auth/AuthProvider";
import { Button } from "../components/ui/button";
import { useI18n } from "../i18n/I18nProvider";
import { browserStorage } from "../lib/storage";
import { ActionError } from "../pages/ContractPage";
import { useAction } from "../pages/useAction";
import { useServices } from "./services";
import { useContractActions } from "./useContract";

const KEPT = "zone.kept";

/** TZ-03: the device shows another time than the contract. Asked once for each pair of zones. */
export function TimezoneQuestion() {
  const { api } = useServices();
  const { me, refreshMe } = useAuth();
  const { t } = useI18n();
  const { busy, error, run } = useAction();
  const { update } = useContractActions();
  const [kept, setKept] = useState(() => browserStorage()?.getItem(KEPT) ?? null);
  const profile = me?.profile.timezone;
  const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (profile === undefined || me?.hasActiveContract !== true) return null;
  const pair = `${profile} ${device}`;
  if (kept === pair) return null;
  if (checkTimezoneMismatch(profile, device, new Date().toISOString()).length === 0) return null;
  return (
    <section className="flex flex-col gap-2 rounded-md border border-amber-300 p-3 text-sm">
      <p>
        {t("zone.question", { device, profile })} {t("zone.effect")}
      </p>
      <ActionError code={error} />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await update(() => api.changeTimezone(device));
              await refreshMe();
            })
          }
        >
          {t("zone.change", { device })}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => {
            browserStorage()?.setItem(KEPT, pair);
            setKept(pair);
          }}
        >
          {t("zone.keep")}
        </Button>
      </div>
    </section>
  );
}
