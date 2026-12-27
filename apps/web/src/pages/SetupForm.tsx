import { type FormEvent, useState } from "react";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Label } from "../components/ui/label";
import { useI18n } from "../i18n/I18nProvider";
import { Legal } from "./Legal";

export type SetupError =
  | "AGE_NOT_CONFIRMED"
  | "INVALID_TIMEZONE"
  | "TZ_CHANGE_REQUIRES_REQUEST"
  | "UNKNOWN";

type Props = {
  initialTimezone: string;
  zones: string[];
  onSave: (values: { ageConfirmed: boolean; timezone: string }) => Promise<void>;
  error: SetupError | null;
};

/** PROF-01, PROF-02: confirm 18+ and the time zone the day settles in. */
export function SetupForm({ initialTimezone, zones, onSave, error }: Props) {
  const { t } = useI18n();
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [timezone, setTimezone] = useState(initialTimezone);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await onSave({ ageConfirmed, timezone });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6">
      <Card>
        <form className="flex flex-col gap-4" onSubmit={(e) => void submit(e)}>
          <h1 className="text-xl font-semibold">{t("setup.title")}</h1>
          <Label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-1"
              checked={ageConfirmed}
              onChange={(e) => setAgeConfirmed(e.target.checked)}
            />
            <span>
              {t("setup.ageLabel")}
              <span className="block text-xs font-normal text-neutral-500">
                {t("setup.ageHint")}
              </span>
            </span>
          </Label>
          <div className="flex flex-col gap-1">
            <Label htmlFor="timezone">{t("setup.timezoneLabel")}</Label>
            <select
              id="timezone"
              className="h-10 rounded-md border border-neutral-300 bg-white px-2 text-sm"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
            >
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
            <p className="text-xs text-neutral-500">{t("setup.timezoneHint")}</p>
          </div>
          {error !== null && (
            <p role="alert" className="text-sm text-red-700">
              {error === "UNKNOWN" ? t("common.error") : t(`setup.error.${error}`)}
            </p>
          )}
          <Button type="submit" disabled={busy}>
            {t("setup.save")}
          </Button>
        </form>
      </Card>
      <Legal account />
    </main>
  );
}
