import { LOCALES } from "@repo/config";
import { createFileRoute } from "@tanstack/react-router";
import { useServices } from "../app/services";
import { useAuth } from "../auth/AuthProvider";
import { Button } from "../components/ui/button";
import { useI18n } from "../i18n/I18nProvider";

function AppHome() {
  const { api } = useServices();
  const { signOut, me, refreshMe } = useAuth();
  const { t, locale, setLocale } = useI18n();

  async function changeLocale(value: string) {
    const next = LOCALES.find((l) => l === value);
    if (next === undefined) return;
    setLocale(next);
    if (!me?.ready) return;
    // The local switch already applied; a failed save only means the email locale stays as it was.
    await api.saveProfile({ locale: next }).catch(() => undefined);
    await refreshMe();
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
            onChange={(e) => void changeLocale(e.target.value)}
          >
            {LOCALES.map((l) => (
              <option key={l} value={l}>
                {t(`locale.${l}`)}
              </option>
            ))}
          </select>
          <Button variant="ghost" size="sm" onClick={() => void signOut()}>
            {t("nav.signOut")}
          </Button>
        </div>
      </header>
      <p className="text-neutral-600">
        {t(me?.hasActiveContract ? "app.home.active" : "app.home.noContract")}
      </p>
    </div>
  );
}

export const Route = createFileRoute("/app")({ component: AppHome });
