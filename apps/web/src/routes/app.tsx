import { LOCALES, RULES } from "@repo/config";
import { createFileRoute, Link, Outlet, useLocation } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useServices } from "../app/services";
import { TimezoneQuestion } from "../app/TimezoneQuestion";
import { useExtension } from "../app/useExtension";
import { useAuth } from "../auth/AuthProvider";
import { Wordmark } from "../components/frames";
import { Button } from "../components/ui/button";
import { Alert } from "../components/ui/notice";
import { useI18n } from "../i18n/I18nProvider";
import { Legal } from "../pages/Legal";

// The ring is drawn inside: the row of tabs scrolls and would cut it off.
const TAB =
  "-outline-offset-2 flex min-h-11 shrink-0 items-center rounded-t-md px-3 font-semibold text-band-muted text-sm hover:text-band-ink data-[status=active]:bg-ground data-[status=active]:text-ink data-[status=active]:[--focus:var(--color-accent)]";

/** The frame of every page under a contract. */
function AppLayout() {
  const { api } = useServices();
  const { signOut, me, refreshMe, session } = useAuth();
  // Without a contract only the record is open, and no browser has to watch anything (OUT-06).
  const active = me?.hasActiveContract === true;
  const problem = useExtension(active ? session?.user.id : undefined);
  const { t, locale, setLocale } = useI18n();

  // On a phone the tabs are wider than the screen: the open one is brought into view.
  const { pathname } = useLocation();
  const tabs = useRef<HTMLElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new page opens another tab
  useEffect(() => {
    const open = tabs.current?.querySelector<HTMLElement>("[aria-current=page]");
    if (tabs.current && open)
      tabs.current.scrollLeft = open.offsetLeft - tabs.current.clientWidth / 3;
  }, [pathname, active, locale]);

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
    <div className="flex min-h-dvh flex-col">
      <header className="bg-band text-band-ink [--focus:var(--color-band-ink)]">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 pt-4 pb-3 sm:px-6">
          <Wordmark />
          <div className="flex items-center gap-1">
            <label className="sr-only" htmlFor="locale">
              {t("nav.language")}
            </label>
            <select
              id="locale"
              className="h-9 rounded-md bg-band px-2 text-band-muted text-sm hover:text-band-ink"
              value={locale}
              onChange={(e) => void changeLocale(e.target.value)}
            >
              {LOCALES.map((l) => (
                <option key={l} value={l}>
                  {t(`locale.${l}`)}
                </option>
              ))}
            </select>
            <Button
              variant="ghost"
              size="sm"
              className="text-band-muted hover:bg-band-line hover:text-band-ink"
              onClick={() => void signOut()}
            >
              {t("nav.signOut")}
            </Button>
          </div>
        </div>
        <nav ref={tabs} className="relative mx-auto flex max-w-5xl overflow-x-auto px-1 sm:px-3">
          {active && (
            <Link to="/app" activeOptions={{ exact: true }} className={TAB}>
              {t("nav.today")}
            </Link>
          )}
          {active && (
            <Link to="/app/report" className={TAB}>
              {t("nav.report")}
            </Link>
          )}
          <Link to="/app/record" className={TAB}>
            {t("nav.record")}
          </Link>
          {active ? (
            <>
              <Link to="/app/contract" className={TAB}>
                {t("nav.contract")}
              </Link>
              <Link to="/app/time-off" className={TAB}>
                {t("nav.timeOff")}
              </Link>
            </>
          ) : (
            <Link to="/onboarding" className={TAB}>
              {t("nav.sign")}
            </Link>
          )}
        </nav>
      </header>
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 pt-6 pb-8 sm:px-6 sm:pt-8">
        {active && problem !== null && (
          <Alert>
            {problem === "missing"
              ? t("app.noExtension", { min: RULES.HEARTBEAT_GAP_VIOLATION_MIN })
              : t("onboarding.blocking.extension.INCOGNITO_REQUIRED")}
          </Alert>
        )}
        {active && <TimezoneQuestion />}
        <Outlet />
        <div className="mt-auto pt-6">
          <Legal account />
        </div>
      </div>
    </div>
  );
}

export const Route = createFileRoute("/app")({ component: AppLayout });
