import { RULES, TERMS } from "@repo/config";
import { type FormEvent, type ReactNode, useState } from "react";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { useI18n } from "../i18n/I18nProvider";
import type {
  ChangeView,
  ContractView,
  EditInput,
  PreviewView,
  ScheduleRange,
  TermsView,
} from "../lib/api";
import { formatDate, formatInstant } from "../lib/dates";
import {
  checkForm,
  contractError,
  editInput,
  formError,
  loadTerms,
  type OpLine,
  opLines,
  RATES,
  rebase,
  type TermsForm,
} from "./contractView";
import { Rows } from "./ScheduleRows";
import { NEW_WINDOW, type Row, toRanges, toRows, WEEKDAYS } from "./scheduleView";
import { useAction } from "./useAction";

type Props = {
  view: ContractView;
  /** Handlers throw ApiError; the page explains it. */
  onPreview: (input: EditInput) => Promise<PreviewView>;
  onSend: (input: EditInput & { preview: string }) => Promise<void>;
  onCancel: (changeId: string) => Promise<void>;
  onSaveProtected: (version: string, blocks: ScheduleRange[]) => Promise<void>;
};
type Action = ReturnType<typeof useAction>;

const AREA = "min-h-24 rounded-md border border-neutral-300 p-2 text-sm";
const SELECT = "h-10 rounded-md border border-neutral-300 bg-white px-2 text-sm";

/** Why the server refused, next to the button that was pressed. */
export function ActionError({ code }: { code: string | null }) {
  const { t } = useI18n();
  if (code === null) return null;
  const { key, params } = contractError(code);
  return (
    <p role="alert" className="text-red-700 text-sm">
      {t(key, params)}
    </p>
  );
}

function useTexts(view: ContractView) {
  const { t, locale } = useI18n();
  const number = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 1 });
  const day = (weekday: number) => {
    const known = WEEKDAYS.find((d) => d === weekday);
    return known === undefined ? "" : t(`weekday.${known}`);
  };
  function line(op: OpLine): string {
    switch (op.type) {
      case "setWindow":
        return t("contract.op.setWindow", { ...op.window, day: day(op.window.weekday) });
      case "removeWindow":
        return op.window === null
          ? t("contract.op.removeOldWindow")
          : t("contract.op.removeWindow", { ...op.window, day: day(op.window.weekday) });
      case "deadline":
        return t("contract.op.deadline", { value: formatDate(locale, op.value) });
      case "mode":
        return `${t("contract.mode")}: ${t(`contract.mode.${op.value}`)}`;
      case "tasksPerHour":
      case "budgetMin":
        return t(`contract.op.${op.type}`, { value: number(op.value) });
      default:
        return t(`contract.op.${op.type}.${op.list}`, { domains: op.domains.join(", ") });
    }
  }
  const at = (instant: string) => formatInstant(locale, instant, view.tz);
  return { t, locale, number, day, line, at };
}

function Change({
  change,
  view,
  now,
  children,
}: {
  change: ChangeView;
  view: ContractView;
  /** When the server answered with this change. */
  now: string;
  children?: ReactNode;
}) {
  const { t, line, at } = useTexts(view);
  const later = Date.parse(change.effectiveAt) > Date.parse(now);
  return (
    <li className="flex items-start justify-between gap-4 py-2">
      <div className="min-w-0">
        <p className="font-medium">
          {later ? t("contract.from", { time: at(change.effectiveAt) }) : t("contract.now")}
        </p>
        <ul>
          {opLines(change.ops, view).map((op) => (
            <li key={line(op)} className="break-words">
              {line(op)}
            </li>
          ))}
        </ul>
      </div>
      {children}
    </li>
  );
}

function Terms({ view, terms }: { view: ContractView; terms: TermsView }) {
  const { t, locale, number, day } = useTexts(view);
  const rows = toRows(terms.schedule.map((w) => ({ ...w, label: null })));
  const items: [string, string][] = [
    [t("contract.deadline"), formatDate(locale, terms.deadline)],
    [
      t("contract.schedule"),
      rows.map((r) => `${r.days.map(day).join(", ")} ${r.start}–${r.end}`).join("; "),
    ],
    [t("contract.tasksPerHour"), number(terms.tasksPerHour)],
    [t("contract.budget"), t("onboarding.sign.budgetValue", { minutes: number(terms.budgetMin) })],
    [t("contract.mode"), t(`contract.mode.${terms.blockMode}`)],
    [t("contract.blocked"), terms.blacklist.join(", ")],
  ];
  if (terms.whitelist.length > 0) items.push([t("contract.allowed"), terms.whitelist.join(", ")]);
  return (
    <dl className="flex flex-col gap-2">
      {items.map(([name, value]) => (
        <div key={name}>
          <dt className="text-neutral-500 text-xs">{name}</dt>
          <dd className="break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Consequences({
  view,
  of,
}: {
  view: ContractView;
  of: Pick<PreviewView, "check" | "blockedStudyDomains">;
}) {
  const { t, number } = useTexts(view);
  const { check, blockedStudyDomains } = of;
  return (
    <>
      {check !== null && (
        <>
          <p>
            {t("contract.needed", {
              range: `${number(check.minHours)}–${number(check.maxHours)}`,
            })}{" "}
            {t("contract.committed", { hours: number(check.committedHours) })}
          </p>
          <p className={check.verdict === "reject" ? "font-medium text-red-700" : "font-medium"}>
            {t(
              check.verdict === "reject"
                ? "contract.verdict.reject"
                : `onboarding.schedule.verdict.${check.verdict}`,
            )}
          </p>
        </>
      )}
      {blockedStudyDomains.length > 0 && (
        <p className="text-amber-800">
          {t("onboarding.blocking.study", { domains: blockedStudyDomains.join(", ") })}
        </p>
      )}
    </>
  );
}

/** TERM-03: the server says what an edit means, and only then can it be sent. */
function EditForm({
  view,
  action,
  onPreview,
  onSend,
}: Pick<Props, "view" | "onPreview" | "onSend"> & { action: Action }) {
  const { t, number, day } = useTexts(view);
  const [state, setState] = useState(() => ({
    form: loadTerms(view.edited),
    loaded: view.edited,
  }));
  const [form, setForm] = [state.form, (form: TermsForm) => setState({ ...state, form })];
  if (JSON.stringify(state.loaded) !== JSON.stringify(view.edited))
    setState({ form: rebase(form, state.loaded, view.edited), loaded: view.edited });
  const [preview, setPreview] = useState<{ of: string; result: PreviewView } | null>(null);
  const set = (patch: Partial<TermsForm>) => setForm({ ...form, ...patch });
  const input = editInput(form, view);
  const key = JSON.stringify(input);
  // Any further edit makes the preview worthless.
  const shown = preview?.of === key ? preview.result : null;
  const { hours, tasks, problem } = checkForm(form, view);
  const rates = [...new Set([...RATES, form.tasksPerHour])];

  function submit(event: FormEvent) {
    event.preventDefault();
    void action.run(async () => {
      if (shown === null) return setPreview({ of: key, result: await onPreview(input) });
      // Whatever comes of it, what was read before is over.
      setPreview(null);
      await onSend({ ...input, preview: shown.preview });
    });
  }

  return (
    <form className="flex flex-col gap-4 text-sm" onSubmit={submit}>
      <h3 className="font-medium">{t("contract.schedule")}</h3>
      <Rows
        name="windows"
        rows={form.windows}
        labels={false}
        onChange={(windows) => set({ windows })}
      />
      <Button
        type="button"
        variant="outline"
        className="self-start"
        onClick={() => set({ windows: [...form.windows, NEW_WINDOW] })}
      >
        {t("onboarding.schedule.addWindow")}
      </Button>
      <div className="flex flex-wrap gap-4">
        <div className="flex flex-col gap-1">
          <Label htmlFor="rate">{t("contract.tasksPerHour")}</Label>
          <select
            id="rate"
            className={SELECT}
            value={form.tasksPerHour}
            onChange={(e) => set({ tasksPerHour: e.target.value })}
          >
            {rates.map((r) => (
              <option key={r} value={r}>
                {number(Number(r))}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="deadline">{t("contract.deadline")}</Label>
          <Input
            id="deadline"
            type="date"
            required
            max="9999-12-31"
            className="w-44"
            value={form.deadline}
            onChange={(e) => set({ deadline: e.target.value })}
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="budget">{t("contract.budgetMin")}</Label>
          <Input
            id="budget"
            type="number"
            required
            min={0}
            max={Math.max(TERMS.BUDGET_MAX_MIN, view.edited.budgetMin)}
            className="w-32"
            value={form.budgetMin}
            onChange={(e) => set({ budgetMin: e.target.value })}
          />
        </div>
      </div>
      <Label htmlFor="blacklist">{t("contract.blacklist")}</Label>
      <textarea
        id="blacklist"
        className={AREA}
        value={form.blacklist}
        onChange={(e) => set({ blacklist: e.target.value })}
      />
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-1"
          checked={form.blockMode === "whitelist"}
          onChange={(e) => set({ blockMode: e.target.checked ? "whitelist" : "blacklist" })}
        />
        {t("onboarding.blocking.whitelistMode")}
      </label>
      <div className="flex flex-col gap-1">
        <Label htmlFor="whitelist">{t("onboarding.blocking.whitelist")}</Label>
        <p className="text-neutral-600">{t("contract.whitelistHint")}</p>
        <textarea
          id="whitelist"
          className={AREA}
          value={form.whitelist}
          onChange={(e) => set({ whitelist: e.target.value })}
        />
      </div>
      {problem === null ? (
        <p>{t("onboarding.schedule.total", { hours: number(hours), tasks })}</p>
      ) : (
        <p className="text-neutral-600">
          {problem.weekday !== null && `${day(problem.weekday)}: `}
          {t(formError(problem.code))}
        </p>
      )}
      <div aria-live="polite">
        {shown !== null && (
          <section className="flex flex-col gap-2 rounded-md border border-neutral-400 p-3">
            <h3 className="font-medium">{t("contract.previewTitle")}</h3>
            <ul className="divide-y divide-neutral-200">
              {shown.changes.map((c) => (
                <Change key={`${c.group}-${c.kind}`} change={c} view={view} now={shown.now} />
              ))}
            </ul>
            <Consequences view={view} of={shown} />
          </section>
        )}
      </div>
      <ActionError code={action.error} />
      <Button type="submit" className="self-end" disabled={action.busy || problem !== null}>
        {t(shown === null ? "contract.preview" : "contract.send")}
      </Button>
    </form>
  );
}

function ProtectedForm({
  view,
  action,
  onSave,
}: {
  view: ContractView;
  action: Action;
  onSave: Props["onSaveProtected"];
}) {
  const { t } = useI18n();
  const [rows, setRows] = useState<Row[]>(() => toRows(view.protectedBlocks));
  const changed = JSON.stringify(rows) !== JSON.stringify(toRows(view.protectedBlocks));
  const incomplete = rows.some((r) => r.days.length === 0);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void action.run(() => onSave(view.version, toRanges(rows)));
      }}
    >
      <Rows name="protected" rows={rows} labels onChange={setRows} />
      <Button
        type="button"
        variant="outline"
        className="self-start"
        onClick={() => setRows([...rows, { days: [], start: "12:00", end: "13:00", label: "" }])}
      >
        {t("onboarding.schedule.addProtected")}
      </Button>
      {incomplete && (
        <p className="text-neutral-600 text-sm">{t("onboarding.schedule.error.ROW_WITHOUT_DAY")}</p>
      )}
      <ActionError code={action.error} />
      <Button type="submit" className="self-end" disabled={action.busy || !changed || incomplete}>
        {t("contract.saveProtected")}
      </Button>
    </form>
  );
}

/** Rules-spec §25: what was signed, what is about to change, and the form that changes it. */
export function ContractPage({ view, onPreview, onSend, onCancel, onSaveProtected }: Props) {
  const { t, at } = useTexts(view);
  // Kept here: the hours start over once the server has others, and the message must stay.
  const [edit, hours, cancel] = [useAction(), useAction(), useAction()];
  const [sent, setSent] = useState(false);
  const { goal, nextZone, pending } = view;
  return (
    <main className="flex flex-col gap-4">
      <header>
        <h1 className="font-semibold text-xl">{t("contract.title")}</h1>
        <p className="text-neutral-600 text-sm">
          {t("contract.zone", { tz: view.tz })}
          {nextZone !== null &&
            ` ${t("contract.nextZone", { time: at(nextZone.effectiveAt), tz: nextZone.tz })}`}
        </p>
      </header>
      <Card className="flex flex-col gap-3 text-sm">
        <h2 className="font-semibold text-base">{t("contract.inForce")}</h2>
        {goal !== null && (
          <div>
            <p className="text-neutral-500 text-xs">{t("contract.goal")}</p>
            <p className="font-medium">{goal.statement}</p>
            <p className="text-neutral-600">{t("contract.goalFixed")}</p>
          </div>
        )}
        <Terms view={view} terms={view.inForce} />
      </Card>
      <Card className="flex flex-col gap-2 text-sm">
        <h2 className="font-semibold text-base">{t("contract.pending")}</h2>
        {pending.length === 0 ? (
          <p>{t("contract.noPending")}</p>
        ) : (
          <ul className="divide-y divide-neutral-200">
            {pending.map((c) => (
              <Change key={c.id} change={c} view={view} now={view.now}>
                {c.cancellable && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="shrink-0"
                    disabled={cancel.busy}
                    onClick={() => void cancel.run(() => onCancel(c.id))}
                  >
                    {t("contract.cancel")}
                  </Button>
                )}
              </Change>
            ))}
          </ul>
        )}
        <ActionError code={cancel.error} />
      </Card>
      {(view.check !== null || view.blockedStudyDomains.length > 0) && (
        <Card className="flex flex-col gap-2 text-sm">
          <h2 className="font-semibold text-base">{t("contract.check")}</h2>
          <Consequences view={view} of={view} />
        </Card>
      )}
      <Card className="flex flex-col gap-3">
        <h2 className="font-semibold">{t("contract.edit")}</h2>
        <p className="text-neutral-600 text-sm">
          {t("contract.editHint", { hours: RULES.RELAX_COOLDOWN_H })}
        </p>
        {sent && (
          <p role="status" className="text-sm">
            {t("contract.sent")}
          </p>
        )}
        <EditForm
          view={view}
          action={edit}
          onPreview={(input) => {
            setSent(false);
            return onPreview(input);
          }}
          onSend={async (input) => {
            await onSend(input);
            setSent(true);
          }}
        />
      </Card>
      <Card className="flex flex-col gap-3">
        <h2 className="font-semibold">{t("onboarding.schedule.protected")}</h2>
        <p className="text-neutral-600 text-sm">{t("contract.protectedHint")}</p>
        <ProtectedForm
          key={JSON.stringify(view.protectedBlocks)}
          view={view}
          action={hours}
          onSave={onSaveProtected}
        />
      </Card>
    </main>
  );
}
