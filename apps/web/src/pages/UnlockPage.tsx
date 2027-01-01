import { RULES } from "@repo/config";
import { sameSentence } from "@repo/core";
import type { UiKey } from "@repo/voice";
import { type ReactNode, useEffect, useState } from "react";
import { TEXT_LINK } from "../components/frames";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Textarea } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Alert } from "../components/ui/notice";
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
  return <p className="title-section tabular-nums">{text(formatClock(left))}</p>;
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
      <p className="title-section">{sentence}</p>
      <Textarea
        id="sentence"
        required
        autoComplete="off"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
      />
      {typed.trim() !== "" && !matches && <Alert>{t("unlock.error.SENTENCE_MISMATCH")}</Alert>}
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
    <main className="flex max-w-3xl flex-col gap-4">
      <header className="flex flex-col items-start gap-2">
        {props.boardLink(TEXT_LINK, t("unlock.back"))}
        <h1 className="title-page">{t("unlock.title")}</h1>
      </header>
      <Card className="flex flex-col gap-3 text-sm">
        <p>
          {t("unlock.cost", { wait: RULES.EMERGENCY_WAIT_MIN, open: RULES.EMERGENCY_OPEN_MIN })}
        </p>
        <p className="text-muted">{t("unlock.left", { left, max: RULES.EMERGENCY_MAX_PER_7D })}</p>
        {state()}
        {(error !== null || props.failed) && <Alert>{t(errorKey(error ?? "UNKNOWN"))}</Alert>}
      </Card>
    </main>
  );
}
