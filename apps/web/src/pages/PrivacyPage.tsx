import { LOCALES } from "@repo/config";
import { privacyPolicy } from "@repo/voice";
import { Button } from "../components/ui/button";
import { useI18n } from "../i18n/I18nProvider";
import { formatDate } from "../lib/dates";

/** ACC-05: readable by anybody, in every language, without the server. */
export function PrivacyPage({ contactEmail }: { contactEmail: string | undefined }) {
  const { t, locale, setLocale } = useI18n();
  const { title, date, intro, sections } = privacyPolicy(locale);
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 p-6 leading-relaxed">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="font-semibold text-2xl">{title}</h1>
        <div className="flex gap-1">
          {LOCALES.map((l) => (
            <Button
              key={l}
              size="sm"
              variant={l === locale ? "outline" : "ghost"}
              aria-pressed={l === locale}
              onClick={() => setLocale(l)}
            >
              {t(`locale.${l}`)}
            </Button>
          ))}
        </div>
      </header>
      <p>{intro}</p>
      {sections.map((s) => (
        <section key={s.title} className="flex flex-col gap-2">
          <h2 className="font-semibold text-lg">{s.title}</h2>
          <ul className="flex list-disc flex-col gap-2 pl-5">
            {s.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      ))}
      {contactEmail !== undefined && (
        <p>
          {t("privacy.contact")}:{" "}
          <a className="underline" href={`mailto:${contactEmail}`}>
            {contactEmail}
          </a>
        </p>
      )}
      <footer className="flex flex-wrap justify-between gap-3 text-neutral-600 text-sm">
        <span>{t("privacy.updated", { date: formatDate(locale, date) })}</span>
        <span className="flex gap-4">
          <a className="underline" href="/account">
            {t("account.title")}
          </a>
          <a className="underline" href="/">
            {t("exit.home")}
          </a>
        </span>
      </footer>
    </main>
  );
}
