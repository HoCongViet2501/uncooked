import { z } from "zod";

/** Worker bindings (secrets come from `wrangler secret` or `.dev.vars`; CLAUDE.md rule 7). */
const Env = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  APP_ORIGIN: z.url(),
});
export type Env = z.output<typeof Env>;

export function parseEnv(bindings: unknown): Env {
  return Env.parse(bindings);
}
