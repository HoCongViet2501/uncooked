import { LOCALES, type Locale } from "@repo/config";
import { createFileRoute } from "@tanstack/react-router";
import { useServices } from "../app/services";
import { useAuth } from "../auth/AuthProvider";
import { Button } from "../components/ui/button";
import { useI18n } from "../i18n/I18nProvider";

function AppHome() {
  const { api } = useServices();
  const { signOut, me } = useAuth();
  const { t, locale, setLocale } = useI18n();

  async function changeLocale(next: Locale) {
    setLocale(next);
    if (me?.ready) await api.saveProfile({ locale: next });
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{t("app.home.title")}</h1>
        <div className="flex items-center gap-2">
          <label className="text-sm text-neutral-600" htmlFor="locale">
            {t("nav.language")}
          </label>
          <select
            id="locale"
            className="h-8 rounded-md border border-neutral-300 px-2 text-sm"
            value={locale}
            onChange={(e) => void changeLocale(e.target.value as Locale)}
          >
            {LOCALES.map((l) => (
              <option key={l} value={l}>
                {l.toUpperCase()}
              </option>
            ))}
          </select>
          <Button variant="ghost" size="sm" onClick={() => void signOut()}>
            {t("nav.signOut")}
          </Button>
        </div>
      </header>
      <p className="text-neutral-600">{t("app.home.noContract")}</p>
    </div>
  );
}

export const Route = createFileRoute("/app")({ component: AppHome });
