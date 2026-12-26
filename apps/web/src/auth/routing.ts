export type AuthState = {
  signedIn: boolean;
  /** PROF-01: 18+ confirmed; null while the profile is loading or signed out. */
  ready: boolean | null;
  /** Null while loading; without an active contract the user is onboarding (plan §7). */
  hasActiveContract: boolean | null;
};

export type Redirect = "/login" | "/setup" | "/app" | "/onboarding";

/** Where an onboarding page without a draft leads; after signing "/onboarding" would loop with the guard. */
export const withoutDraft = (me: { hasActiveContract?: boolean | undefined } | undefined) =>
  me?.hasActiveContract ? ("/app" as const) : ("/onboarding" as const);

const under = (path: string, root: string) => path === root || path.startsWith(`${root}/`);
const isApp = (path: string) => under(path, "/app");
/** Outlives contracts (OUT-06). */
const RECORD = "/app/record";
const isOnboarding = (path: string) => under(path, "/onboarding");
const isProtected = (path: string) => isApp(path) || isOnboarding(path) || path === "/setup";

/**
 * Where to send the user from `path`, or null to stay (PROF-01, plan §7). "wait": the profile is
 * still loading, so a protected page must not render yet.
 */
export function routeFor(path: string, state: AuthState): Redirect | "wait" | null {
  if (!state.signedIn) return isProtected(path) ? "/login" : null;
  if (state.ready === null) return isProtected(path) || path === "/login" ? "wait" : null;
  if (!state.ready) return isApp(path) || isOnboarding(path) || path === "/login" ? "/setup" : null;
  const home = state.hasActiveContract ? "/app" : "/onboarding";
  if (path === "/login" || path === "/setup") return home;
  if (isApp(path) && path !== RECORD && !state.hasActiveContract) return "/onboarding";
  if (isOnboarding(path) && state.hasActiveContract) return "/app";
  return null;
}
