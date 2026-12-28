import { createRootRoute, Navigate, Outlet, useLocation } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useAuth } from "../auth/AuthProvider";
import { routeFor } from "../auth/routing";
import { useI18n } from "../i18n/I18nProvider";
import { ErrorScreen } from "../pages/ErrorScreen";

/** Sends the user to /login, /setup or /app according to routeFor (PROF-01). */
function Guard() {
  const { session, me, meFailed, refreshMe, signOut } = useAuth();
  const { t, locale, setLocale } = useI18n();
  const { pathname } = useLocation();
  const profileLocale = me?.profile.locale;

  // Follow the profile's locale when it loads or changes, not on every local switch.
  const applied = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (profileLocale === undefined || profileLocale === applied.current) return;
    applied.current = profileLocale;
    if (profileLocale !== locale) setLocale(profileLocale);
  }, [profileLocale, locale, setLocale]);

  // These need no profile. Nothing may take the place of the one last warning (EXIT-02), of the
  // privacy page (ACC-05), or of deleting an account that is stuck (ACC-06).
  if (["/exit", "/privacy", "/account"].includes(pathname)) return <Outlet />;
  if (session === undefined) return <p className="p-6 text-neutral-500">{t("common.loading")}</p>;
  if (meFailed && session !== null) return <ErrorScreen onRetry={refreshMe} onSignOut={signOut} />;
  const target = routeFor(pathname, {
    signedIn: session !== null,
    ready: me?.ready ?? null,
    hasActiveContract: me === undefined ? null : (me.hasActiveContract ?? false),
  });
  if (target === "wait") return <p className="p-6 text-neutral-500">{t("common.loading")}</p>;
  if (target !== null) return <Navigate to={target} replace />;
  return <Outlet />;
}

export const Route = createRootRoute({ component: Guard });
