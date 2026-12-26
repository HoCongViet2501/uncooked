import { fetchLeetcodeProfile, fetchPublicRepo } from "@repo/verifiers";
import { createAi } from "./ai";
import { createApp } from "./app";
import { newOwnershipCode } from "./code";
import { parseEnv } from "./env";
import { readPdf } from "./pdf";
import { supabaseGithubUsername, supabaseSourcesStore } from "./sources-store";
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
      sources: supabaseSourcesStore(db),
      ...createAi(env),
      leetcodeProfile: (username) => fetchLeetcodeProfile(username),
      publicRepo: (fullName) => fetchPublicRepo(fullName),
      githubUsername: supabaseGithubUsername(db),
      readPdf: (bytes) => readPdf(bytes),
      newCode: newOwnershipCode,
      now: () => new Date().toISOString(),
    });
    return app.fetch(request, bindings, ctx);
  },
};
