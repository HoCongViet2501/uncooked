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
  /** Optional, both or none: without them no email is sent (OUT-07). */
  EMAIL_API_KEY: optional(z.string()),
  EMAIL_FROM: optional(
    z.string().regex(/^([^\s<>@]+@[^\s<>@]+|[^<>\r\n]+ <[^\s<>@]+@[^\s<>@]+>)$/),
  ),
  // Compared with the Origin header, so keep only scheme://host:port (no trailing slash).
  APP_ORIGIN: z.url().transform((url) => new URL(url).origin),
});
export type Env = z.output<typeof Env>;

export function parseEnv(bindings: unknown): Env {
  return Env.parse(bindings);
}
