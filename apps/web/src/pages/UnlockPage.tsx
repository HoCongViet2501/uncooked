import { RULES } from "@repo/config";
import { sameSentence } from "@repo/core";
import type { UiKey } from "@repo/voice";
import { type ReactNode, useEffect, useState } from "react";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Label } from "../components/ui/label";
import { useI18n } from "../i18n/I18nProvider";
import type { UnlockView } from "../lib/api";
import { formatTime } from "../lib/dates";
import { formatClock } from "./placementView";
import { useAction } from "./useAction";
import { useSecondsLeft } from "./useSecondsLeft";

type Props = {
  view: UnlockView;
  receivedAt: number;
  timeZone: string;
  now?: () => number;
  /** The last question to the server failed; `view` is from before. */
  failed: boolean;
  /** Handlers throw ApiError; the page explains it. */
  onRequest: () => Promise<void>;
  onConfirm: (id: string, sentence: string) => Promise<void>;
  /** A wait is over: ask the server what holds now. */
  onOver: () => void;
  boardLink: (className: string, children: ReactNode) => ReactNode;
};

const ERRORS = [
  "LOCKDOWN_ACTIVE",
  "REQUEST_PENDING",
  "LIMIT_REACHED",
  "NOT_YET_ELIGIBLE",
  "REQUEST_EXPIRED",
  "SENTENCE_MISMATCH",
  "NO_CONTRACT",
] as const;
const errorKey = (code: string): UiKey =>
  `unlock.error.${ERRORS.find((e) => e === code) ?? "UNKNOWN"}`;
const ERROR = "text-red-700";

type CountdownProps = Required<Pick<Props, "view" | "receivedAt" | "now" | "onOver">> & {
  until: string;
  text: (time: string) => string;
};

function Countdown({ view, receivedAt, now, onOver, until, text }: CountdownProps) {
  const seconds = (Date.parse(until) - Date.parse(view.now)) / 1000;
  const left = useSecondsLeft(seconds, receivedAt, now);
  const over = left === 0;
  useEffect(() => {
    if (over) onOver();
  }, [over, onOver]);
  return <p>{text(formatClock(left))}</p>;
}

function ConfirmForm(props: { sentence: string; busy: boolean; onSend: (typed: string) => void }) {
  const { sentence, busy, onSend } = props;
  const { t } = useI18n();
  const [typed, setTyped] = useState("");
  const matches = sameSentence(typed, sentence);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSend(typed);
      }}
    >
      <Label htmlFor="sentence">{t("unlock.type")}</Label>
      <p className="font-medium text-base">{sentence}</p>
      <textarea
        id="sentence"
        required
        autoComplete="off"
        className="min-h-20 rounded-md border border-neutral-300 p-2"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
      />
      {typed.trim() !== "" && !matches && (
        <p role="alert" className={ERROR}>
          {t("unlock.error.SENTENCE_MISMATCH")}
        </p>
      )}
      <Button type="submit" className="self-end" disabled={busy || !matches}>
        {t("unlock.confirm")}
      </Button>
    </form>
  );
}

/** EMG-11: request, wait, type the sentence, and the lock opens for a few minutes. */
export function UnlockPage(props: Props) {
  const { view, receivedAt, timeZone, now = Date.now, onOver, onRequest, onConfirm } = props;
  const { t, locale } = useI18n();
  const { busy, error, run } = useAction();
  const { pending, openUntil, blocked, left, sentence } = view;
  const time = (instant: string) => formatTime(locale, instant, timeZone);
  const clock = { view, receivedAt, now, onOver };

  function state() {
    if (openUntil !== null)
      return (
        <Countdown
          key="open"
          {...clock}
          until={openUntil}
          text={(left) => t("unlock.open", { until: time(openUntil), time: left })}
        />
      );
    if (pending === null)
      return blocked === null ? (
        <Button className="self-start" disabled={busy} onClick={() => void run(onRequest)}>
          {t("unlock.request")}
        </Button>
      ) : (
        <p>{t(errorKey(blocked))}</p>
      );
    const { id, eligibleAt, confirmBy } = pending;
    if (Date.parse(view.now) < Date.parse(eligibleAt))
      return (
        <Countdown
          key="wait"
          {...clock}
          until={eligibleAt}
          text={(left) =>
            t("unlock.waiting", { time: left, from: time(eligibleAt), until: time(confirmBy) })
          }
        />
      );
    return (
      <>
        <Countdown
          key="confirm"
          {...clock}
          until={confirmBy}
          text={(left) => t("unlock.confirmWithin", { time: left })}
        />
        <ConfirmForm
          sentence={sentence}
          busy={busy}
          onSend={(typed) => void run(() => onConfirm(id, typed))}
        />
      </>
    );
  }

  return (
    <main className="flex flex-col gap-4">
      <header className="flex items-start justify-between gap-4">
        <h1 className="font-semibold text-xl">{t("unlock.title")}</h1>
        {props.boardLink("text-neutral-600 text-sm underline", t("unlock.back"))}
      </header>
      <Card className="flex flex-col gap-3 text-sm">
        <p>
          {t("unlock.cost", { wait: RULES.EMERGENCY_WAIT_MIN, open: RULES.EMERGENCY_OPEN_MIN })}
        </p>
        <p className="text-neutral-600">
          {t("unlock.left", { left, max: RULES.EMERGENCY_MAX_PER_7D })}
        </p>
        {state()}
        {(error !== null || props.failed) && (
          <p role="alert" className={ERROR}>
            {t(errorKey(error ?? "UNKNOWN"))}
          </p>
        )}
      </Card>
    </main>
  );
}
