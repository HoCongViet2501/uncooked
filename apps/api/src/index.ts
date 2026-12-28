import {
  fetchLeetcodeProfile,
  fetchLeetcodeStats,
  fetchModels,
  fetchProblemsByTag,
  fetchPublicRepo,
  fetchRecentAccepted,
  fetchRepos,
} from "@repo/verifiers";
import { createAi } from "./ai";
import { createApp } from "./app";
import { newOwnershipCode, randomUnit } from "./code";
import { fakeExtension, parseEnv } from "./env";
import { supabaseEngineStore } from "./jobs/engine-store";
import { refreshPools } from "./jobs/refresh-pools";
import { runTick } from "./jobs/run";
import { readPdf } from "./pdf";
import { supabasePlacementStore } from "./placement-store";
import { supabaseScheduleStore } from "./schedule-store";
import { supabaseSigningStore } from "./signing-store";
import { supabaseGithubUsername, supabaseSourcesStore } from "./sources-store";
import {
  serviceClient,
  supabaseOnboardingStore,
  supabaseProfileStore,
  supabaseTokenVerifier,
} from "./store";

/** The once-a-day cron of wrangler.toml; every other cron is the five-minute one. */
const DAILY_CRON = "15 19 * * *";
const now = () => new Date().toISOString();

// Cloudflare Workers requires the handlers as the default export.
export default {
  async scheduled(controller: ScheduledController, bindings: unknown): Promise<void> {
    const env = parseEnv(bindings);
    const store = supabaseEngineStore(
      serviceClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY),
    );
    // Ids and counts only: no user text and no secrets in the logs.
    const log = (message: string, info: Record<string, unknown>) => console.info(message, info);
    if (controller.cron === DAILY_CRON) {
      await refreshPools({
        savePool: store.savePool,
        problemsByTag: (tag) => fetchProblemsByTag(tag),
        models: () => fetchModels(),
        repos: (today) => fetchRepos(today),
        now,
        log,
      });
      return;
    }
    await runTick({
      store,
      writePlan: createAi(env).writePlan,
      random: randomUnit,
      now,
      emit: (contractId, events) => log("events", { contractId, types: events.map((e) => e.type) }),
      log,
    });
  },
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
      placements: supabasePlacementStore(db),
      schedules: supabaseScheduleStore(db),
      signing: supabaseSigningStore(db, { fakeExtension: fakeExtension(env) }),
      ...createAi(env),
      leetcodeProfile: (username) => fetchLeetcodeProfile(username),
      leetcodeStats: (username) => fetchLeetcodeStats(username),
      recentAccepted: (username) => fetchRecentAccepted(username),
      publicRepo: (fullName) => fetchPublicRepo(fullName),
      githubUsername: supabaseGithubUsername(db),
      readPdf: (bytes) => readPdf(bytes),
      newCode: newOwnershipCode,
      random: randomUnit,
      now,
    });
    return app.fetch(request, bindings, ctx);
  },
};
