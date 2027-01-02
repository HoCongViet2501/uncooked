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
            className="flex min-w-0 flex-col gap-4 rounded-md border border-line p-4"
          >
            <legend className="px-1 text-muted text-xs">
              {t("onboarding.schedule.row", { number: index + 1 })}
            </legend>
            <div className="grid max-w-sm grid-cols-7 gap-1.5">
              {WEEKDAYS.map((day) => (
                <label
                  key={day}
                  className="relative flex h-11 items-center justify-center rounded-md border border-line-strong font-semibold font-stretch-condensed text-sm hover:bg-hover has-checked:border-accent has-checked:bg-accent forced-colors:has-checked:border-4 has-checked:text-accent-ink has-focus-visible:outline-2 has-focus-visible:outline-accent has-focus-visible:outline-offset-2"
                >
                  {/* Over the whole label, so that it is what a finger or a test presses. */}
                  <input
                    type="checkbox"
                    className="absolute inset-0 size-full cursor-pointer opacity-0"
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
            <div className="flex flex-wrap items-end gap-3">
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
