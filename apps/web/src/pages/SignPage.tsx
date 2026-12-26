import { BLOCK_PRESETS, type BlockPreset, RULES } from "@repo/config";
import { sameSentence } from "@repo/core";
import type { UiKey } from "@repo/voice";
import { type ReactNode, useState } from "react";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Label } from "../components/ui/label";
import { useI18n } from "../i18n/I18nProvider";
import type { SignView } from "../lib/api";
import { toRows } from "./scheduleView";
import { useAction } from "./useAction";

type Props = {
  view: SignView;
  /** Throws ApiError; the page explains it. */
  onSign: (sentence: string) => Promise<void>;
};

const ERRORS = [
  "SUMMARY_CHANGED",
  "SENTENCE_MISMATCH",
  "NOT_READY_TO_SIGN",
  "CONTRACT_ACTIVE",
] as const;
const errorKey = (code: string): UiKey =>
  `onboarding.sign.error.${ERRORS.find((e) => e === code) ?? "UNKNOWN"}`;

function Term({ name, children }: { name: UiKey; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
      <dt className="text-neutral-500">{t(name)}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Plan §7 step 8 (ONB-17): everything the user agrees to, then the sentence. */
export function SignPage({ view, onSign }: Props) {
  const { t, locale } = useI18n();
  const { busy, error, run } = useAction();
  const [typed, setTyped] = useState("");
  // The summary is read again when the tab gets focus: new terms have to be noticed and typed for.
  const [read, setRead] = useState({ version: view.version, changed: false });
  if (read.version !== view.version) {
    setRead({ version: view.version, changed: true });
    setTyped("");
  }
  const matches = sameSentence(typed, view.sentence);
  const message =
    error ??
    (typed.trim() !== "" && !matches
      ? "SENTENCE_MISMATCH"
      : read.changed
        ? "SUMMARY_CHANGED"
        : null);
  const date = (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${iso}T00:00:00Z`));
  const { goal, blocklist } = view;
  const hours = (ranges: SignView["protectedBlocks"]) =>
    toRows(ranges).map((row) => {
      const days = row.days.map((d) => t(`weekday.${d}`)).join(", ");
      const text = `${days} ${row.start}–${row.end}${row.label === "" ? "" : ` (${row.label})`}`;
      return <p key={text}>{text}</p>;
    });
  const presets = blocklist.presets.filter((p): p is BlockPreset =>
    Object.hasOwn(BLOCK_PRESETS, p),
  );
  const level = (["beginner", "intermediate", "advanced"] as const).find((l) => l === view.level);

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 p-6">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-semibold text-xl">{t("onboarding.sign.title")}</h1>
          <p className="text-neutral-600 text-sm">{t("onboarding.sign.hint")}</p>
        </div>
        <a className="text-neutral-600 text-sm underline" href="/onboarding/blocking">
          {t("onboarding.sign.back")}
        </a>
      </header>
      <Card>
        <dl className="flex flex-col gap-3 text-sm">
          <Term name="onboarding.sign.goal">
            <p className="font-medium">{goal.statement}</p>
            <p>
              {goal.metric}: {goal.target}
            </p>
            {goal.assumptions.map((a) => (
              <p key={a} className="text-neutral-600">
                {a}
              </p>
            ))}
          </Term>
          <Term name="onboarding.sign.deadline">{date(goal.deadline)}</Term>
          <Term name="onboarding.sign.level">
            {level === undefined ? view.level : t(`onboarding.placement.level.${level}`)}
          </Term>
          <Term name="onboarding.sign.phases">{view.phases.join(" → ")}</Term>
          <Term name="onboarding.sign.windows">
            {hours(view.windows.map((w) => ({ ...w, label: null })))}
            <p>{t("onboarding.sign.tasks", { tasks: view.tasksPerWeek })}</p>
            <p className="text-neutral-600">
              {t(
                view.verdict === "ok"
                  ? "onboarding.schedule.verdict.ok"
                  : "onboarding.schedule.verdict.ok_with_warning",
              )}
            </p>
          </Term>
          {view.protectedBlocks.length > 0 && (
            <Term name="onboarding.sign.protected">{hours(view.protectedBlocks)}</Term>
          )}
          <Term name="onboarding.sign.timezone">{view.timezone}</Term>
          <Term name="onboarding.sign.blocked">
            {[
              ...presets.map((p) => t(`onboarding.blocking.preset.${p}`)),
              ...blocklist.custom,
            ].join(", ")}
            {presets.length > 0 && (
              <p className="text-neutral-500 text-xs">
                {presets.flatMap((p) => [...BLOCK_PRESETS[p]]).join(", ")}
              </p>
            )}
            {view.blockedStudyDomains.length > 0 && (
              <p className="text-amber-800">
                {t("onboarding.blocking.study", { domains: view.blockedStudyDomains.join(", ") })}
              </p>
            )}
          </Term>
          {blocklist.blockMode === "whitelist" && (
            <Term name="onboarding.sign.whitelist">{blocklist.whitelist.join(", ")}</Term>
          )}
          <Term name="onboarding.sign.budget">
            {t("onboarding.sign.budgetValue", { minutes: view.budgetMin })}
          </Term>
          <Term name="onboarding.sign.firstDay">{date(view.firstDay)}</Term>
        </dl>
      </Card>
      <Card className="flex flex-col gap-3 text-sm">
        <p>{t("onboarding.sign.rules", { hours: RULES.RELAX_COOLDOWN_H })}</p>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => onSign(typed));
          }}
        >
          <Label htmlFor="sentence">{t("onboarding.sign.type")}</Label>
          <p className="font-medium text-base">{view.sentence}</p>
          <textarea
            id="sentence"
            required
            autoComplete="off"
            className="min-h-20 rounded-md border border-neutral-300 p-2"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
          {message !== null && (
            <p role="alert" className="text-red-700">
              {t(errorKey(message))}
            </p>
          )}
          <Button type="submit" className="self-end" disabled={busy || !matches}>
            {t("onboarding.sign.submit")}
          </Button>
        </form>
      </Card>
    </main>
  );
}
