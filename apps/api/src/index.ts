import { createApp } from "./app";
import { parseEnv } from "./env";
import { serviceClient, supabaseProfileStore, supabaseTokenVerifier } from "./store";

// Cloudflare Workers requires the handler as the default export.
export default {
  fetch(request: Request, bindings: unknown, ctx: ExecutionContext): Response | Promise<Response> {
    let env: ReturnType<typeof parseEnv>;
    try {
      env = parseEnv(bindings);
    } catch (error) {
      // Log which bindings are wrong (never their values); answer without details.
      const paths =
        error instanceof Error && "issues" in error && Array.isArray(error.issues)
          ? error.issues.map((i: { path: PropertyKey[] }) => i.path.join("."))
          : [];
      console.error("Invalid worker bindings:", paths);
      return Response.json({ error: "CONFIGURATION" }, { status: 500 });
    }
    const db = serviceClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
    const app = createApp({
      allowedOrigin: env.APP_ORIGIN,
      verifyToken: supabaseTokenVerifier(db),
      store: supabaseProfileStore(db),
    });
    return app.fetch(request, bindings, ctx);
  },
};
