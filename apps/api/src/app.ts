import { APP_NAME } from "@repo/config";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { requireReady, requireUser } from "./auth";
import { meRoutes } from "./routes/me";
import { type OnboardingDeps, onboardingRoutes } from "./routes/onboarding";

export type Deps = OnboardingDeps & {
  /** The web app origin; the only one allowed by CORS (Review Focus 5). */
  allowedOrigin: string;
  verifyToken: (token: string) => Promise<string | null>;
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
  app.get("/health", (c) => c.json({ ok: true, app: APP_NAME }));
  app.use("/me/*", requireUser(deps.verifyToken));
  app.use("/me", requireUser(deps.verifyToken));
  app.route("/me", meRoutes(deps.store, deps.onboarding));
  app.use("/onboarding/*", requireUser(deps.verifyToken), requireReady(deps.store));
  app.route("/onboarding", onboardingRoutes(deps));
  return app;
}
