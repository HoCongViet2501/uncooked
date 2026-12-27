import { LOCALES } from "@repo/config";
import { isConfirmPhrase } from "@repo/core";
import { deletePhrase, type UiKey } from "@repo/voice";
import { useState } from "react";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { useI18n } from "../i18n/I18nProvider";
import { Legal } from "./Legal";
import { useAction } from "./useAction";

/** Without an answer, or with one about a fault, it may well be gone. */
const errorKey = (code: string): UiKey => {
  if (code === "PHRASE_MISMATCH" || code === "UNAUTHORIZED") return `account.error.${code}`;
  return "account.error.UNKNOWN";
};

type Props = {
  gone: boolean;
  /** Throws ApiError; the page explains it. */
  onDelete: (phrase: string) => Promise<void>;
};

/** ACC-01, ACC-06: what deleting takes away, then the phrase that does it. */
export function AccountPage({ gone, onDelete }: Props) {
  const { t, locale } = useI18n();
  const { busy, error, run } = useAction();
  const [typed, setTyped] = useState("");
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-4 p-6">
      <h1 className="font-semibold text-xl">{t("account.title")}</h1>
      <Card className="flex flex-col gap-3 text-sm">
        {gone ? (
          <p role="status" className="font-medium text-base">
            {t("account.gone")}
          </p>
        ) : (
          <>
            <h2 className="font-semibold text-base">{t("account.delete")}</h2>
            <p>{t("account.what")}</p>
            <p className="text-neutral-600">
              {t("account.locks")} {t("account.mail")}
            </p>
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                void run(() => onDelete(typed));
              }}
            >
              <Label htmlFor="phrase">{t("account.type", { phrase: deletePhrase(locale) })}</Label>
              <Input
                id="phrase"
                required
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
              />
              {error !== null && (
                <p role="alert" className="text-red-700">
                  {t(errorKey(error))}
                </p>
              )}
              <Button
                type="submit"
                className="self-end"
                disabled={busy || !isConfirmPhrase(typed, LOCALES.map(deletePhrase))}
              >
                {t("account.submit")}
              </Button>
            </form>
          </>
        )}
      </Card>
      <Legal home />
    </main>
  );
}
