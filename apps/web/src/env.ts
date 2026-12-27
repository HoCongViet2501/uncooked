import { EXTENSION_ID } from "@repo/config";
import { z } from "zod";

/** Public build-time variables only; the web app never holds secrets (CLAUDE.md rule 7). */
const WebEnv = z.object({
  VITE_SUPABASE_URL: z.url(),
  VITE_SUPABASE_ANON_KEY: z.string().min(1),
  VITE_API_ORIGIN: z.url(),
  /** The store gives the extension another id than an unpacked build has (M15). */
  VITE_EXTENSION_ID: z
    .string()
    .regex(/^[a-p]{32}$/)
    .default(EXTENSION_ID),
  VITE_AUTH_PROVIDERS: z.string().optional(),
  /** Shown on the privacy page; empty means none (ACC-05). */
  VITE_CONTACT_EMAIL: z.union([z.literal(""), z.email()]).optional(),
});

const OAuthProvider = z.enum(["github", "google"]);
export type OAuthProvider = z.output<typeof OAuthProvider>;

export type WebConfig = {
  VITE_SUPABASE_URL: string;
  VITE_SUPABASE_ANON_KEY: string;
  VITE_API_ORIGIN: string;
  VITE_EXTENSION_ID: string;
  /** OAuth buttons to show; only providers configured in Supabase (decisions 2026-12-23). */
  authProviders: OAuthProvider[];
  contactEmail: string | undefined;
};

export function parseWebEnv(raw: Record<string, unknown>): WebConfig {
  const { VITE_AUTH_PROVIDERS, VITE_CONTACT_EMAIL, ...rest } = WebEnv.parse(raw);
  const names = (VITE_AUTH_PROVIDERS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");
  return {
    ...rest,
    authProviders: names.map((n) => OAuthProvider.parse(n)),
    contactEmail: VITE_CONTACT_EMAIL || undefined,
  };
}
