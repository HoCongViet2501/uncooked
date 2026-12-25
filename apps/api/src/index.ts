import {
  buildGoalPrompt,
  createModelChain,
  GOAL_PROMPT_VERSION,
  generateStructured,
  NormalizedGoal,
} from "@repo/ai";
import { createApp } from "./app";
import { parseEnv } from "./env";
import {
  serviceClient,
  supabaseOnboardingStore,
  supabaseProfileStore,
  supabaseTokenVerifier,
} from "./store";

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
      onboarding: supabaseOnboardingStore(db),
      normalizeGoal: (input) => {
        const { system, prompt } = buildGoalPrompt(input);
        return generateStructured({
          chain: createModelChain({
            gemini: env.GEMINI_API_KEY,
            openrouter: env.OPENROUTER_API_KEY,
          }),
          schema: NormalizedGoal,
          system,
          prompt,
          locale: input.locale,
          promptVersion: GOAL_PROMPT_VERSION,
          mode: "interactive",
          onResult: (info) => console.info("ai", GOAL_PROMPT_VERSION, info),
        });
      },
      now: () => new Date().toISOString(),
    });
    return app.fetch(request, bindings, ctx);
  },
};
