import { LOCALES, RULES } from "@repo/config";
import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { useServices } from "../app/services";
import { TimezoneQuestion } from "../app/TimezoneQuestion";
import { useExtension } from "../app/useExtension";
import { useAuth } from "../auth/AuthProvider";
import { Button } from "../components/ui/button";
import { useI18n } from "../i18n/I18nProvider";
import { Legal } from "../pages/Legal";

const NAV = "text-neutral-600 text-sm underline-offset-4 hover:underline";
const ACTIVE = { className: "font-semibold text-neutral-900" };

/** The frame of every page under a contract. */
function AppLayout() {
  const { api } = useServices();
  const { signOut, me, refreshMe, session } = useAuth();
  // Without a contract only the record is open, and no browser has to watch anything (OUT-06).
  const active = me?.hasActiveContract === true;
  const problem = useExtension(active ? session?.user.id : undefined);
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
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-x-4 gap-y-1">
          {active && (
            <Link to="/app" activeOptions={{ exact: true }} className={NAV} activeProps={ACTIVE}>
              {t("nav.today")}
            </Link>
          )}
          {active && (
            <Link to="/app/report" className={NAV} activeProps={ACTIVE}>
              {t("nav.report")}
            </Link>
          )}
          <Link to="/app/record" className={NAV} activeProps={ACTIVE}>
            {t("nav.record")}
          </Link>
          {active ? (
            <>
              <Link to="/app/contract" className={NAV} activeProps={ACTIVE}>
                {t("nav.contract")}
              </Link>
              <Link to="/app/time-off" className={NAV} activeProps={ACTIVE}>
                {t("nav.timeOff")}
              </Link>
            </>
          ) : (
            <Link to="/onboarding" className={NAV}>
              {t("nav.sign")}
            </Link>
          )}
        </nav>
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
      {active && problem !== null && (
        <p role="alert" className="rounded-md border border-red-300 p-3 text-red-700 text-sm">
          {problem === "missing"
            ? t("app.noExtension", { min: RULES.HEARTBEAT_GAP_VIOLATION_MIN })
            : t("onboarding.blocking.extension.INCOGNITO_REQUIRED")}
        </p>
      )}
      {active && <TimezoneQuestion />}
      <Outlet />
      <Legal account />
    </div>
  );
}

export const Route = createFileRoute("/app")({ component: AppLayout });
