import type { CoreEvent } from "@repo/core";
import {
  fetchCommits,
  fetchLeetcodeProfile,
  fetchLeetcodeStats,
  fetchModels,
  fetchProblemsByTag,
  fetchPublicRepo,
  fetchRecentAccepted,
  fetchRepos,
} from "@repo/verifiers";
import { removeOrphans, supabaseAccountStore } from "./account/account";
import { createAi } from "./ai";
import { supabaseAiCallStore } from "./ai-calls";
import { createApp } from "./app";
import { supabaseBoardStore } from "./board/board-store";
import { newOwnershipCode, randomUnit } from "./code";
import { supabaseExitStore } from "./contract/exit-store";
import { supabaseTermsStore } from "./contract/terms-store";
import { resendMailer } from "./email/resend";
import { type Env, parseEnv } from "./env";
import { supabaseDeviceStore } from "./extension/device-store";
import { supabaseLockStore } from "./extension/lock-store";
import { supabaseEngineStore } from "./jobs/engine-store";
import { runHourly } from "./jobs/hourly";
import { recordLateStarts } from "./jobs/late-start";
import { supabaseOutboxStore } from "./jobs/outbox-store";
import { refreshPools } from "./jobs/refresh-pools";
import { supabaseReportStore } from "./jobs/report-store";
import { runTick } from "./jobs/run";
import { supabaseWatchStore } from "./jobs/watch-store";
import { readPdf } from "./pdf";
import { supabasePlacementStore } from "./placement-store";
import { supabaseScheduleStore } from "./schedule-store";
import { supabaseSigningStore } from "./signing-store";
import { supabaseGithubUsername, supabaseSourcesStore } from "./sources-store";
import {
  type ServiceClient,
  serviceClient,
  supabaseOnboardingStore,
  supabaseProfileStore,
  supabaseTokenVerifier,
} from "./store";
import type { WorkDeps } from "./work/deps";
import { sweepGrading } from "./work/sweep";
import { supabaseWorkStore } from "./work/work-store";

/** The crons of wrangler.toml besides the five-minute planner. */
const DAILY_CRON = "15 19 * * *";
const GRADING_CRON = "2-57/5 * * * *";
const HOURLY_CRON = "7 * * * *";
const now = () => new Date().toISOString();
// Ids and counts only: no user text and no secrets in the logs.
const log = (message: string, info: Record<string, unknown>) => console.info(message, info);
const emit = (contractId: string, events: CoreEvent[]) =>
  log("events", { contractId, types: events.map((e) => e.type) });

function workDeps(env: Env, db: ServiceClient): WorkDeps {
  const { gradeText, gradeImage, writeTaskQuiz } = createAi(env);
  return {
    work: supabaseWorkStore(db),
    engine: supabaseEngineStore(db),
    recentAccepted: (username) => fetchRecentAccepted(username),
    commits: (query) => fetchCommits({ ...query, token: env.GITHUB_TOKEN }),
    gradeText,
    gradeImage,
    writeTaskQuiz,
    random: randomUnit,
    now,
    emit,
    log,
  };
}

/** Null without an account; the mail then waits until it is too old (OUT-07, OUT-09). */
function emailOf({ EMAIL_API_KEY: apiKey, EMAIL_FROM: from }: Env, db: ServiceClient) {
  if (apiKey === undefined || from === undefined) return null;
  // Called as a plain function: Workers refuse a fetch that belongs to an object.
  const send = resendMailer({ apiKey, from, fetch: (url, init) => fetch(url, init) });
  return { outbox: supabaseOutboxStore(db, log), send };
}

// Cloudflare Workers requires the handlers as the default export.
export default {
  async scheduled(controller: ScheduledController, bindings: unknown): Promise<void> {
    const env = parseEnv(bindings);
    const db = serviceClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
    const watch = { store: supabaseWatchStore(db, log), now, emit, log };
    if (controller.cron === GRADING_CRON) {
      // First, because grading can take minutes and a late start is only due for a while.
      await recordLateStarts(watch);
      await sweepGrading(workDeps(env, db));
      return;
    }
    if (controller.cron === HOURLY_CRON) {
      await runHourly({
        ...watch,
        reports: supabaseReportStore(db, log),
        email: emailOf(env, db),
      });
      return;
    }
    const store = supabaseEngineStore(db);
    if (controller.cron === DAILY_CRON) {
      await removeOrphans({ accounts: supabaseAccountStore(db), now, log });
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
      emit,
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
      signing: supabaseSigningStore(db),
      ...createAi(env),
      tasks: workDeps(env, db),
      board: supabaseBoardStore(db),
      devices: supabaseDeviceStore(db),
      locks: supabaseLockStore(db),
      terms: supabaseTermsStore(db),
      exits: supabaseExitStore(db),
      accounts: supabaseAccountStore(db),
      aiCalls: supabaseAiCallStore(db),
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
