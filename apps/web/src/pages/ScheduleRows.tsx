import { SCHEDULE_LIMITS } from "@repo/config";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { useI18n } from "../i18n/I18nProvider";
import { type Row, WEEKDAYS } from "./scheduleView";

/** Hours of the week, one fieldset per range. */
export function Rows({
  name,
  rows,
  labels,
  onChange,
}: {
  name: "windows" | "protected";
  rows: Row[];
  labels: boolean;
  onChange: (rows: Row[]) => void;
}) {
  const { t } = useI18n();
  const set = (index: number, patch: Partial<Row>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  return (
    <>
      {rows.map((row, index) => {
        const id = `${name}-${index}`;
        return (
          // Rows have no identity of their own; every field is controlled.
          <fieldset
            key={id}
            className="flex flex-col gap-2 rounded-md border border-neutral-200 p-3"
          >
            <legend className="px-1 text-neutral-500 text-xs">
              {t("onboarding.schedule.row", { number: index + 1 })}
            </legend>
            <div className="flex flex-wrap gap-2">
              {WEEKDAYS.map((day) => (
                <label key={day} className="flex items-center gap-1 text-sm">
                  <input
                    type="checkbox"
                    checked={row.days.includes(day)}
                    onChange={(e) =>
                      set(index, {
                        days: e.target.checked
                          ? [...row.days, day].sort((a, b) => a - b)
                          : row.days.filter((d) => d !== day),
                      })
                    }
                  />
                  {t(`weekday.${day}`)}
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex flex-col gap-1">
                <Label htmlFor={`${id}-start`}>{t("onboarding.schedule.from")}</Label>
                <Input
                  id={`${id}-start`}
                  type="time"
                  required
                  className="w-32"
                  value={row.start}
                  onChange={(e) => set(index, { start: e.target.value })}
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor={`${id}-end`}>{t("onboarding.schedule.to")}</Label>
                <Input
                  id={`${id}-end`}
                  type="time"
                  required
                  className="w-32"
                  value={row.end}
                  onChange={(e) => set(index, { end: e.target.value })}
                />
              </div>
              {labels && (
                <div className="flex min-w-32 flex-1 flex-col gap-1">
                  <Label htmlFor={`${id}-label`}>{t("onboarding.schedule.label")}</Label>
                  <Input
                    id={`${id}-label`}
                    maxLength={SCHEDULE_LIMITS.MAX_LABEL}
                    value={row.label}
                    onChange={(e) => set(index, { label: e.target.value })}
                  />
                </div>
              )}
              <Button
                type="button"
                variant="ghost"
                onClick={() => onChange(rows.filter((_, i) => i !== index))}
              >
                {t("onboarding.schedule.remove")}
              </Button>
            </div>
          </fieldset>
        );
      })}
    </>
  );
}
