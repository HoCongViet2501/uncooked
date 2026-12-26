import { RULES } from "@repo/config";
import { type ReactNode, useState } from "react";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { useI18n } from "../i18n/I18nProvider";
import type { ContractView } from "../lib/api";
import { formatDate, formatInstant } from "../lib/dates";
import { ActionError } from "./ContractPage";
import { contractError } from "./contractView";
import { useAction } from "./useAction";

type Props = {
  view: ContractView;
  /** Handlers throw ApiError; the page explains it. */
  onRest: (date: string) => Promise<void>;
  onCancelRest: (id: string) => Promise<void>;
  onSick: () => Promise<void>;
  onLock: (hours: number) => Promise<void>;
};

const HOURS = Array.from(
  { length: RULES.LOCKDOWN_MAX_H - RULES.LOCKDOWN_MIN_H + 1 },
  (_, i) => RULES.LOCKDOWN_MIN_H + i,
);

function Part({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-3 text-sm">
      <h2 className="font-semibold text-base">{title}</h2>
      <p className="text-neutral-600">{hint}</p>
      {children}
    </Card>
  );
}

/** The pressed button goes away; the keyboard goes on from the one that took its place. */
const focus = (el: HTMLButtonElement | null) => el?.focus();

/** What cannot be taken back asks once more. */
function Twice(props: {
  first: string;
  second: string;
  busy: boolean;
  onConfirm: () => Promise<unknown>;
}) {
  const { t } = useI18n();
  const [asked, setAsked] = useState<boolean | null>(null);
  if (asked !== true)
    return (
      <Button
        ref={asked === null ? null : focus}
        variant="outline"
        className="self-start"
        onClick={() => setAsked(true)}
      >
        {props.first}
      </Button>
    );
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        ref={focus}
        disabled={props.busy}
        onClick={() => void props.onConfirm().then(() => setAsked(false))}
      >
        {props.second}
      </Button>
      <Button variant="ghost" disabled={props.busy} onClick={() => setAsked(false)}>
        {t("timeOff.back")}
      </Button>
    </div>
  );
}

function RestDays({ view, onRest, onCancelRest }: Pick<Props, "view" | "onRest" | "onCancelRest">) {
  const { t, locale } = useI18n();
  const { busy, error, run } = useAction();
  const [date, setDate] = useState("");
  const { restDays } = view;
  return (
    <Part
      title={t("timeOff.rest")}
      hint={t("timeOff.restHint", { max: RULES.REST_DAYS_PER_MONTH, notice: RULES.REST_NOTICE_H })}
    >
      {restDays.length === 0 ? (
        <p>{t("timeOff.noRest")}</p>
      ) : (
        <ul className="divide-y divide-neutral-200">
          {restDays.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-4 py-2">
              <span>
                {formatDate(locale, r.date)} · {t(`timeOff.kind.${r.kind}`)}
              </span>
              {r.cancellable && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => void run(() => onCancelRest(r.id))}
                >
                  {t("timeOff.cancel")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => onRest(date)).then((done) => {
            if (done) setDate("");
          });
        }}
      >
        <div className="flex flex-col gap-1">
          <Label htmlFor="rest-date">{t("timeOff.date")}</Label>
          <Input
            id="rest-date"
            type="date"
            required
            max="9999-12-31"
            className="w-44"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        <Button type="submit" variant="outline" disabled={busy}>
          {t("timeOff.request")}
        </Button>
      </form>
      <ActionError code={error} />
    </Part>
  );
}

function SickDay({ view, onSick }: Pick<Props, "view" | "onSick">) {
  const { t } = useI18n();
  const { busy, error, run } = useAction();
  return (
    <Part
      title={t("timeOff.sick")}
      hint={t("timeOff.sickHint", { max: RULES.SICK_DAYS_PER_MONTH })}
    >
      {view.sickDay === null ? (
        <Twice
          first={t("timeOff.takeSick")}
          second={t("timeOff.confirmSick")}
          busy={busy}
          onConfirm={() => run(onSick)}
        />
      ) : (
        <p>{t(contractError(view.sickDay).key)}</p>
      )}
      <ActionError code={error} />
    </Part>
  );
}

function Lockdown({ view, onLock }: Pick<Props, "view" | "onLock">) {
  const { t, locale } = useI18n();
  const { busy, error, run } = useAction();
  const [hours, setHours] = useState<number>(RULES.LOCKDOWN_MIN_H);
  const { lockdown } = view;
  const { whitelist } = view.inForce;
  return (
    <Part title={t("timeOff.lockdown")} hint={t("timeOff.lockdownHint")}>
      {/* LOCK-05: said before it starts. */}
      <p className="text-amber-800">
        {whitelist.length === 0
          ? t("timeOff.lockdownNothing")
          : t("timeOff.lockdownOpen", { domains: whitelist.join(", ") })}
      </p>
      {lockdown !== null && (
        <p className="font-medium">
          {t(`timeOff.locked.${lockdown.kind}`, {
            time: formatInstant(locale, lockdown.endsAt, view.tz),
          })}
        </p>
      )}
      {lockdown?.kind !== "voluntary" && (
        <>
          <div className="flex flex-col gap-1 self-start">
            <Label htmlFor="hours">{t("timeOff.hours")}</Label>
            <select
              id="hours"
              className="h-10 rounded-md border border-neutral-300 bg-white px-2"
              value={hours}
              onChange={(e) => setHours(Number(e.target.value))}
            >
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
          </div>
          <Twice
            // Other hours are another question.
            key={hours}
            first={t("timeOff.lock")}
            second={t("timeOff.confirmLock", { hours })}
            busy={busy}
            onConfirm={() => run(() => onLock(hours))}
          />
        </>
      )}
      <ActionError code={error} />
    </Part>
  );
}

/** Rest and sick days (§12) and voluntary lockdown (§13). */
export function TimeOffPage(props: Props) {
  const { t } = useI18n();
  return (
    <main className="flex flex-col gap-4">
      <h1 className="font-semibold text-xl">{t("timeOff.title")}</h1>
      <RestDays {...props} />
      <SickDay {...props} />
      <Lockdown {...props} />
    </main>
  );
}
