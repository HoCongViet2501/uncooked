import { z } from "zod";

/** Public build-time variables only; the web app never holds secrets (CLAUDE.md rule 7). */
const WebEnv = z.object({
  VITE_SUPABASE_URL: z.url(),
  VITE_SUPABASE_ANON_KEY: z.string().min(1),
  VITE_API_ORIGIN: z.url(),
  VITE_AUTH_PROVIDERS: z.string().optional(),
});

const OAuthProvider = z.enum(["github", "google"]);
export type OAuthProvider = z.output<typeof OAuthProvider>;

export type WebConfig = {
  VITE_SUPABASE_URL: string;
  VITE_SUPABASE_ANON_KEY: string;
  VITE_API_ORIGIN: string;
  /** OAuth buttons to show; only providers configured in Supabase (decisions 2026-12-23). */
  authProviders: OAuthProvider[];
};

export function parseWebEnv(raw: Record<string, unknown>): WebConfig {
  const { VITE_AUTH_PROVIDERS, ...rest } = WebEnv.parse(raw);
  const names = (VITE_AUTH_PROVIDERS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");
  return { ...rest, authProviders: names.map((n) => OAuthProvider.parse(n)) };
}
