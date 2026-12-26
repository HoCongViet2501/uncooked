import { SIGN_IN_HOSTS } from "@repo/config";
import { z } from "zod";

/** Public addresses, fixed when the extension is built (CLAUDE.md rule 7: no secrets here). */
const Origins = z.object({
  VITE_APP_ORIGIN: z.url().default("http://localhost:5173"),
  VITE_API_ORIGIN: z.url().default("http://localhost:8787"),
  VITE_SUPABASE_URL: z.url().default("http://127.0.0.1:54521"),
});

export function parseOrigins(env: Record<string, unknown>) {
  const { VITE_APP_ORIGIN, VITE_API_ORIGIN, VITE_SUPABASE_URL } = Origins.parse(env);
  const [app, api, supabase] = [VITE_APP_ORIGIN, VITE_API_ORIGIN, VITE_SUPABASE_URL].map(
    (url) => new URL(url),
  ) as [URL, URL, URL];
  return {
    app: app.origin,
    api: api.origin,
    /** Never blocked, in any state (ENF-15). */
    alwaysAllow: [...new Set([app.hostname, api.hostname, supabase.hostname, ...SIGN_IN_HOSTS])],
  };
}
export type Origins = ReturnType<typeof parseOrigins>;
