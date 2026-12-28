import { APP_NAME } from "@repo/config";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { type AccountDeps, accountRoutes } from "./account/account";
import { requireReady, requireUser, type VerifyToken } from "./auth";
import { reasonOf } from "./jobs/reason";
import { boardRoutes } from "./routes/board";
import { type ContractDeps, contractRoutes } from "./routes/contract";
import { type ExitDeps, leaveRoutes, terminateRoutes } from "./routes/exit";
import { deviceRoutes, type ExtensionDeps, extensionRoutes } from "./routes/extension";
import { meRoutes } from "./routes/me";
import { type OnboardingDeps, onboardingRoutes } from "./routes/onboarding";
import { type PlacementDeps, placementRoutes } from "./routes/placement";
import { type ScheduleDeps, scheduleRoutes } from "./routes/schedule";
import { blockingRoutes, type SigningDeps, signRoutes } from "./routes/signing";
import { type SourcesDeps, sourcesRoutes } from "./routes/sources";
import { type TaskDeps, taskRoutes } from "./routes/tasks";
import { unlockRoutes } from "./routes/unlock";

export type Deps = OnboardingDeps &
  SourcesDeps &
  PlacementDeps &
  ScheduleDeps &
  SigningDeps &
  TaskDeps &
  ExtensionDeps &
  ContractDeps &
  ExitDeps &
  AccountDeps & {
    /** The web app origin; the only one allowed by CORS (Review Focus 5). */
    allowedOrigin: string;
    verifyToken: VerifyToken;
  };

export function createApp(deps: Deps) {
  const app = new Hono();
  app.use(
    "*",
    cors({
      origin: (origin) => (origin === deps.allowedOrigin ? origin : null),
      allowHeaders: ["Authorization", "Content-Type"],
      allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      maxAge: 600,
    }),
  );
  // Hono hands only an Error to onError, and supabase-js answers with plain objects: without this the
  // request would end without an answer that the browser may read, and without a line in the log.
  app.use("*", async (_c, next) => {
    try {
      await next();
    } catch (error) {
      throw error instanceof Error ? error : new Error(reasonOf(error));
    }
  });
  app.onError((error, c) => {
    console.error("request failed", {
      method: c.req.method,
      path: c.req.path,
      reason: reasonOf(error),
    });
    return c.json({ error: "INTERNAL" }, 500);
  });
  app.get("/health", (c) => c.json({ ok: true, app: APP_NAME }));
  app.use("/me/*", requireUser(deps.verifyToken));
  app.use("/me", requireUser(deps.verifyToken));
  app.route("/me", meRoutes(deps));
  app.route("/me", boardRoutes(deps));
  app.route("/me", deviceRoutes(deps));
  app.use("/onboarding/*", requireUser(deps.verifyToken), requireReady(deps.store));
  app.route("/onboarding", onboardingRoutes(deps));
  // Before the step 3 routes, whose middleware covers every later /onboarding path.
  app.route("/onboarding/placement", placementRoutes(deps));
  app.route("/onboarding/schedule", scheduleRoutes(deps));
  app.route("/onboarding/blocking", blockingRoutes(deps));
  app.route("/onboarding/sign", signRoutes(deps));
  // After the goal routes: these require a confirmed goal (ONB-03).
  app.route("/onboarding", sourcesRoutes(deps));
  app.use("/tasks/*", requireUser(deps.verifyToken), requireReady(deps.store));
  app.route("/tasks", taskRoutes(deps));
  app.use("/unlock/*", requireUser(deps.verifyToken), requireReady(deps.store));
  app.route("/unlock", unlockRoutes(deps));
  app.use("/contract/*", requireUser(deps.verifyToken), requireReady(deps.store));
  app.use("/contract", requireUser(deps.verifyToken), requireReady(deps.store));
  app.route("/contract", contractRoutes(deps));
  app.route("/contract", terminateRoutes(deps));
  // Whatever state the user is in (ACC-01).
  app.use("/account/*", requireUser(deps.verifyToken));
  app.route("/account", accountRoutes(deps));
  // For a browser that lost the extension, with a token of its own (EXIT-02).
  app.route("/exit", leaveRoutes(deps));
  // Not for users: these routes check the token of a device themselves (EXT-02).
  app.route("/ext", extensionRoutes(deps));
  return app;
}
