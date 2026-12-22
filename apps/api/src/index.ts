import { createApp } from "./app";
import { parseEnv } from "./env";
import { serviceClient, supabaseProfileStore, supabaseTokenVerifier } from "./store";

// Cloudflare Workers requires the handler as the default export.
export default {
  fetch(request: Request, bindings: unknown, ctx: ExecutionContext) {
    const env = parseEnv(bindings);
    const db = serviceClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
    const app = createApp({
      allowedOrigin: env.APP_ORIGIN,
      verifyToken: supabaseTokenVerifier(db),
      store: supabaseProfileStore(db),
    });
    return app.fetch(request, bindings, ctx);
  },
};
