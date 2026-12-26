import { z } from "zod";

/** Worker bindings (secrets come from `wrangler secret` or `.dev.vars`; CLAUDE.md rule 7). */
const Env = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  // AI keys are optional: a missing key drops that provider from the chain (packages/ai).
  GEMINI_API_KEY: z.string().min(1).optional(),
  OPENROUTER_API_KEY: z.string().min(1).optional(),
  // Compared with the Origin header, so keep only scheme://host:port (no trailing slash).
  APP_ORIGIN: z.url().transform((url) => new URL(url).origin),
});
export type Env = z.output<typeof Env>;

export function parseEnv(bindings: unknown): Env {
  return Env.parse(bindings);
}
