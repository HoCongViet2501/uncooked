import { z } from "zod";

/** An optional binding; an empty line in .dev.vars counts as missing. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

/** Worker bindings (secrets come from `wrangler secret` or `.dev.vars`; CLAUDE.md rule 7). */
const Env = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  // AI keys are optional: a missing key drops that provider from the chain (packages/ai).
  GEMINI_API_KEY: optional(z.string()),
  OPENROUTER_API_KEY: optional(z.string()),
  /** Optional, without any permission: raises GitHub's limit for reading public commits (VER-02). */
  GITHUB_TOKEN: optional(z.string()),
  /** Local development only, until the extension exists (M11): pretend it is installed (ONB-16). */
  DEV_FAKE_EXTENSION: optional(z.enum(["true", "false"])),
  // Compared with the Origin header, so keep only scheme://host:port (no trailing slash).
  APP_ORIGIN: z.url().transform((url) => new URL(url).origin),
});
export type Env = z.output<typeof Env>;

/** The flag counts only next to a local Supabase, so a deployment cannot skip the check. */
export const fakeExtension = (env: Env): boolean =>
  env.DEV_FAKE_EXTENSION === "true" &&
  ["127.0.0.1", "localhost"].includes(new URL(env.SUPABASE_URL).hostname);

export function parseEnv(bindings: unknown): Env {
  return Env.parse(bindings);
}
