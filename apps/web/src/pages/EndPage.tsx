import { LOCALES, RULES } from "@repo/config";
import { isConfirmPhrase } from "@repo/core";
import { exitPhrase, lastWarning, type UiKey } from "@repo/voice";
import { type ReactNode, useState } from "react";
import { TEXT_LINK } from "../components/frames";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Alert } from "../components/ui/notice";
import { useI18n } from "../i18n/I18nProvider";
import type { ExitFactsView } from "../lib/api";
import { useAction } from "./useAction";

type Props = {
  facts: ExitFactsView;
  /** Throws ApiError; the page explains it. A contract that is over already is no error. */
  onEnd: (phrase: string) => Promise<void>;
  contractLink: (className: string, children: ReactNode) => ReactNode;
};

const ERRORS = ["PHRASE_MISMATCH", "TRY_AGAIN"] as const;
/** Without an answer it may well have ended. */
const errorKey = (code: string): UiKey =>
  `end.error.${ERRORS.find((e) => e === code) ?? "UNKNOWN"}`;

/** Plan §15, OUT-01, OUT-02: the last warning, then the phrase that ends the contract. */
export function EndPage({ facts, onEnd, contractLink }: Props) {
  const { t, locale } = useI18n();
  const { busy, error, run } = useAction();
  const [typed, setTyped] = useState("");
  const phrase = exitPhrase(locale);
  return (
    <main className="flex max-w-3xl flex-col gap-4">
      <header className="flex flex-col items-start gap-2">
        {contractLink(TEXT_LINK, t("end.back"))}
        <h1 className="title-page">{t("end.title")}</h1>
      </header>
      <Card className="flex flex-col gap-3 text-sm">
        <p className="title-slip">{lastWarning(locale, facts, "before")}</p>
        <ul className="list-disc pl-5 text-muted">
          <li>{t("end.unlocks")}</li>
          <li>{t("end.record")}</li>
          <li>{t("end.lockdown", { hours: RULES.BANKRUPTCY_LOCKDOWN_H })}</li>
        </ul>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => onEnd(typed));
          }}
        >
          <Label htmlFor="phrase">{t("end.type", { phrase })}</Label>
          <Input
            id="phrase"
            required
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
          {error !== null && <Alert>{t(errorKey(error))}</Alert>}
          <Button
            type="submit"
            variant="danger"
            className="self-end"
            disabled={busy || !isConfirmPhrase(typed, LOCALES.map(exitPhrase))}
          >
            {t("end.submit")}
          </Button>
        </form>
      </Card>
    </main>
  );
}
