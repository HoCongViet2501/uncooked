export type AuthState = {
  signedIn: boolean;
  /** PROF-01: 18+ confirmed; null while the profile is loading or signed out. */
  ready: boolean | null;
};

const isApp = (path: string) => path === "/app" || path.startsWith("/app/");

/** Where to send the user from `path`, or null to stay (PROF-01, plan §7 step 1). */
export type Redirect = "/login" | "/setup" | "/app";

export function routeFor(path: string, state: AuthState): Redirect | null {
  if (!state.signedIn) return isApp(path) || path === "/setup" ? "/login" : null;
  if (state.ready === null) return null;
  if (!state.ready) return isApp(path) || path === "/login" ? "/setup" : null;
  return path === "/login" || path === "/setup" ? "/app" : null;
}
