import { lastWarning } from "@repo/voice";
import { EntryFrame } from "../components/frames";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Alert } from "../components/ui/notice";
import { useI18n } from "../i18n/I18nProvider";
import type { LeaveView } from "../lib/api";
import { formatInstant } from "../lib/dates";
import { Legal } from "./Legal";

type Props = {
  /** Null while the server is asked. */
  answer: LeaveView | { result: "lost" } | "failed" | null;
  onRetry: () => void;
};

/** Plan §15: what Chrome opens when the extension is removed; the one last warning (EXIT-02). */
export function ExitPage({ answer, onRetry }: Props) {
  const { t, locale } = useI18n();
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  function content() {
    if (answer === null) return <p className="text-muted">{t("common.loading")}</p>;
    if (answer === "failed")
      return (
        <>
          <Alert>{t("exit.failed")}</Alert>
          <Button className="self-start" onClick={onRetry}>
            {t("exit.retry")}
          </Button>
        </>
      );
    if (answer.result === "ended")
      return <p className="font-medium">{lastWarning(locale, answer.facts, "after")}</p>;
    if (answer.result === "kept")
      return (
        <>
          <p>{t("exit.kept", { time: formatInstant(locale, answer.otherSeenAt, zone) })}</p>
          <p className="text-muted text-sm">{t("exit.keptHint")}</p>
        </>
      );
    return <p>{t(answer.result === "lost" ? "exit.lost" : "exit.none")}</p>;
  }
  return (
    <EntryFrame>
      <Card className="flex flex-col gap-4">
        <h1 className="title-page">{t("exit.title")}</h1>
        {content()}
        <a className="text-muted text-sm underline underline-offset-4 hover:text-ink" href="/">
          {t("exit.home")}
        </a>
      </Card>
      <Legal account />
    </EntryFrame>
  );
}
