import { useI18n } from "../i18n/I18nProvider";

const LINK = "underline-offset-4 hover:text-ink hover:underline";

/** The small links below a page: privacy for everybody, the account for whoever has one. */
export function Legal({ account = false, home = false }: { account?: boolean; home?: boolean }) {
  const { t } = useI18n();
  return (
    <footer className="flex flex-wrap gap-x-4 gap-y-1 text-muted text-sm">
      {home && (
        <a className={LINK} href="/">
          {t("exit.home")}
        </a>
      )}
      <a className={LINK} href="/privacy">
        {t("privacy.link")}
      </a>
      {account && (
        <a className={LINK} href="/account">
          {t("account.title")}
        </a>
      )}
    </footer>
  );
}
