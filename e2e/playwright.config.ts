import { defineConfig } from "@playwright/test";
import { EXTENSION_ID } from "../packages/config/src/extension";
import { API, APP, OUTSIDE_PORT, supabase } from "./stack";

const { API_URL, ANON_KEY, SERVICE_ROLE_KEY } = supabase();
const vars = {
  SUPABASE_URL: API_URL,
  SUPABASE_SERVICE_ROLE_KEY: SERVICE_ROLE_KEY,
  APP_ORIGIN: APP,
  OUTSIDE_ORIGIN: `http://127.0.0.1:${OUTSIDE_PORT}`,
  // Not a key: the "AI" is e2e/outside.ts.
  GEMINI_API_KEY: "e2e",
  EMAIL_API_KEY: "e2e",
  EMAIL_FROM: "from@e2e.test",
};
const publicEnv = {
  VITE_SUPABASE_URL: API_URL,
  VITE_SUPABASE_ANON_KEY: ANON_KEY,
  VITE_API_ORIGIN: API,
  VITE_APP_ORIGIN: APP,
  // Set here, so that a .env.local of a developer changes nothing.
  VITE_AUTH_PROVIDERS: "",
  VITE_EXTENSION_ID: EXTENSION_ID,
};

export default defineConfig({
  testMatch: "stack.e2e.ts",
  // One user, one browser, one long story.
  workers: 1,
  timeout: 240_000,
  expect: { timeout: 20_000 },
  outputDir: ".output/results",
  webServer: [
    {
      command: `wrangler dev --config e2e/wrangler.toml --port 8787 ${Object.entries(vars)
        .map(([key, value]) => `--var "${key}:${value}"`)
        .join(" ")}`,
      cwd: "../apps/api",
      env: { PATH: `./node_modules/.bin:${process.env.PATH}`, CI: "1" },
      url: `${API}/health`,
      timeout: 60_000,
      stdout: "pipe",
    },
    {
      command: "vite build --outDir dist-e2e && vite preview --outDir dist-e2e --port 5173",
      cwd: "../apps/web",
      env: { ...publicEnv, PATH: `./node_modules/.bin:${process.env.PATH}` },
      url: APP,
      timeout: 120_000,
    },
  ],
});
