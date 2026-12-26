import { SCHEDULE_LIMITS } from "@repo/config";
import type { UiKey } from "@repo/voice";
import { type FormEvent, useState } from "react";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { useI18n } from "../i18n/I18nProvider";
import type { ScheduleInput, ScheduleView } from "../lib/api";
import {
  isChanged,
  loadForm,
  NEW_WINDOW,
  previewSchedule,
  type Row,
  syncForm,
  toRanges,
  WEEKDAYS,
} from "./scheduleView";
import { useAction } from "./useAction";

type Props = {
  view: ScheduleView;
  /** Handlers throw ApiError; the page explains it. */
  onSave: (input: ScheduleInput) => Promise<void>;
  onEstimate: () => Promise<void>;
  onExtend: (deadline: string) => Promise<void>;
};

const ERRORS = [
  "SCHEDULE_EMPTY",
  "ROW_WITHOUT_DAY",
  "INVALID_TIME",
  "WINDOW_TOO_SHORT",
  "WINDOW_CROSSES_MIDNIGHT",
  "WINDOW_TOO_EARLY",
  "WINDOWS_OVERLAP",
  "OVERLAPS_PROTECTED",
  "DAILY_CAP",
  "DEADLINE_NOT_LATER",
  "DEADLINE_TOO_SOON",
  "DEADLINE_TOO_FAR",
  "INVALID_DEADLINE",
  "DRAFT_CHANGED",
  "AI_UNAVAILABLE",
] as const;
const errorKey = (code: string): UiKey =>
  `onboarding.schedule.error.${ERRORS.find((e) => e === code) ?? "UNKNOWN"}`;

function Rows({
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

function Feasibility({
  view,
  busy,
  onEstimate,
  onExtend,
}: {
  view: ScheduleView;
  busy: boolean;
  onEstimate: () => void;
  /** True once the deadline has moved. */
  onExtend: (deadline: string) => Promise<boolean>;
}) {
  const { t, locale } = useI18n();
  const [deadline, setDeadline] = useState("");
  const { estimate, assessment } = view;
  // One decimal; missing hours round up, so adding what the page says is enough.
  const number = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 1 });
  const missing = (n: number) => number(Math.ceil(n * 10) / 10);
  const date = (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${iso}T00:00:00Z`));
  if (estimate === null || assessment === null)
    return (
      <Card className="flex flex-col gap-3">
        <h2 className="font-medium">{t("onboarding.schedule.check")}</h2>
        <Button className="self-end" disabled={busy} onClick={onEstimate}>
          {t("onboarding.schedule.estimate")}
        </Button>
      </Card>
    );
  const rejected = assessment.verdict === "reject";
  return (
    <Card className="flex flex-col gap-3 text-sm">
      <h2 className="font-medium text-base">{t("onboarding.schedule.check")}</h2>
      <p>
        {t("onboarding.schedule.needed", {
          range: `${number(estimate.minHours)}–${number(estimate.maxHours)}`,
        })}
      </p>
      <p className="text-neutral-600">{estimate.why}</p>
      <p>
        {t("onboarding.schedule.committed", {
          hours: number(assessment.committedHours),
          deadline: date(view.deadline),
        })}
      </p>
      <p className={rejected ? "font-medium text-red-700" : "font-medium"}>
        {t(`onboarding.schedule.verdict.${assessment.verdict}`)}
      </p>
      {rejected && (
        <>
          <p>{t("onboarding.schedule.short", { hours: missing(assessment.shortHours) })}</p>
          {assessment.feasibleDeadline === null ? (
            <p>{t("onboarding.schedule.noDeadline")}</p>
          ) : (
            <Button
              className="self-start"
              disabled={busy}
              onClick={() => void onExtend(assessment.feasibleDeadline ?? view.deadline)}
            >
              {t("onboarding.schedule.extendTo", { deadline: date(assessment.feasibleDeadline) })}
            </Button>
          )}
        </>
      )}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void onExtend(deadline).then((moved) => {
            if (moved) setDeadline("");
          });
        }}
      >
        <div className="flex flex-col gap-1">
          <Label htmlFor="deadline">{t("onboarding.schedule.later")}</Label>
          <Input
            id="deadline"
            type="date"
            required
            min={view.deadline}
            // Without a maximum the browser accepts years with six digits.
            max="9999-12-31"
            className="w-44"
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
          />
        </div>
        <Button type="submit" variant="outline" disabled={busy}>
          {t("onboarding.schedule.extend")}
        </Button>
      </form>
      {!rejected && (
        <a className="self-end font-medium underline" href="/onboarding/blocking">
          {t("onboarding.schedule.next")}
        </a>
      )}
    </Card>
  );
}

/** Plan §7 steps 5 and 6: weekly hours, protected hours and the feasibility check. */
export function SchedulePage({ view, onSave, onEstimate, onExtend }: Props) {
  const { t, locale } = useI18n();
  const { busy, error, run } = useAction();
  const [form, setForm] = useState(() => loadForm(view, t("onboarding.schedule.sleep")));
  const synced = syncForm(form, view);
  if (synced !== form) setForm(synced);
  const { windows, blocks } = synced;
  const setWindows = (rows: Row[]) => setForm({ ...synced, windows: rows });
  const setBlocks = (rows: Row[]) => setForm({ ...synced, blocks: rows });
  const preview = previewSchedule(windows, blocks, view.tasksPerHour);
  const changed = isChanged(synced);
  const number = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 1 });

  function submit(event: FormEvent) {
    event.preventDefault();
    void run(() =>
      onSave({
        windows: toRanges(windows).map(({ label: _label, ...range }) => range),
        protectedBlocks: toRanges(blocks),
      }),
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 p-6">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-semibold text-xl">{t("onboarding.schedule.title")}</h1>
          <p className="text-neutral-600 text-sm">
            {t("onboarding.schedule.hint", { tz: view.timezone })}
          </p>
        </div>
        <a className="text-neutral-600 text-sm underline" href="/onboarding/placement">
          {t("onboarding.schedule.back")}
        </a>
      </header>
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <Card className="flex flex-col gap-3">
          <h2 className="font-medium">{t("onboarding.schedule.windows")}</h2>
          <p className="text-neutral-600 text-sm">{t("onboarding.schedule.windowsHint")}</p>
          <Rows name="windows" rows={windows} labels={false} onChange={setWindows} />
          <Button
            type="button"
            variant="outline"
            className="self-start"
            onClick={() => setWindows([...windows, NEW_WINDOW])}
          >
            {t("onboarding.schedule.addWindow")}
          </Button>
        </Card>
        <Card className="flex flex-col gap-3">
          <h2 className="font-medium">{t("onboarding.schedule.protected")}</h2>
          <p className="text-neutral-600 text-sm">{t("onboarding.schedule.protectedHint")}</p>
          <Rows name="protected" rows={blocks} labels onChange={setBlocks} />
          <Button
            type="button"
            variant="outline"
            className="self-start"
            onClick={() =>
              setBlocks([...blocks, { days: [], start: "12:00", end: "13:00", label: "" }])
            }
          >
            {t("onboarding.schedule.addProtected")}
          </Button>
        </Card>
        <Card className="flex flex-col gap-3 text-sm">
          {preview.problem === null ? (
            <p>
              {t("onboarding.schedule.total", {
                hours: number(preview.hours),
                tasks: preview.tasks,
              })}
            </p>
          ) : (
            <p className="text-neutral-600">
              {preview.problem.weekday !== null && `${t(`weekday.${preview.problem.weekday}`)}: `}
              {t(errorKey(preview.problem.code))}
            </p>
          )}
          <p className="text-neutral-500">{t("onboarding.schedule.devices")}</p>
          <Button
            type="submit"
            className="self-end"
            disabled={busy || preview.problem !== null || !changed}
          >
            {t(changed ? "onboarding.schedule.save" : "onboarding.schedule.saved")}
          </Button>
          <p role="status" className="text-neutral-600">
            {busy && t("onboarding.schedule.busy")}
          </p>
          {error !== null && (
            <p role="alert" className="text-red-700">
              {t(errorKey(error))}
            </p>
          )}
        </Card>
      </form>
      {/* The verdict belongs to the saved schedule, not to edits on the page. */}
      {view.windows.length > 0 && !changed && (
        <Feasibility
          view={view}
          busy={busy}
          onEstimate={() => void run(onEstimate)}
          onExtend={(deadline) => run(() => onExtend(deadline))}
        />
      )}
    </main>
  );
}
