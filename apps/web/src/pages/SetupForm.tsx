import { type FormEvent, useState } from "react";
import { EntryFrame } from "../components/frames";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Select } from "../components/ui/input";
import { Choice, Label } from "../components/ui/label";
import { Alert } from "../components/ui/notice";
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
    <EntryFrame tagline>
      <Card>
        <form className="flex flex-col gap-4" onSubmit={(e) => void submit(e)}>
          <h1 className="title-page">{t("setup.title")}</h1>
          <Choice>
            <input
              type="checkbox"
              checked={ageConfirmed}
              onChange={(e) => setAgeConfirmed(e.target.checked)}
            />
            <span>
              {t("setup.ageLabel")}
              <span className="block text-xs font-normal text-muted">{t("setup.ageHint")}</span>
            </span>
          </Choice>
          <div className="flex flex-col gap-1">
            <Label htmlFor="timezone">{t("setup.timezoneLabel")}</Label>
            <Select id="timezone" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </Select>
            <p className="text-xs text-muted">{t("setup.timezoneHint")}</p>
          </div>
          {error !== null && (
            <Alert>{error === "UNKNOWN" ? t("common.error") : t(`setup.error.${error}`)}</Alert>
          )}
          <Button type="submit" disabled={busy}>
            {t("setup.save")}
          </Button>
        </form>
      </Card>
      <Legal account />
    </EntryFrame>
  );
}
