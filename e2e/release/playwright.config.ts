import { defineConfig } from "@playwright/test";

/** Addresses that exist nowhere; the test answers for them. */
const env = {
  VITE_SUPABASE_URL: "https://abc.supabase.co",
  VITE_API_ORIGIN: "https://api.app.example",
  VITE_SUPABASE_ANON_KEY: "sb_publishable_test",
  VITE_CONTACT_EMAIL: "privacy@app.example",
  VITE_AUTH_PROVIDERS: "github",
};

/** The web app as it is released: the built files, served with their headers by wrangler. */
export default defineConfig({
  testDir: ".",
  testMatch: "*.e2e.ts",
  timeout: 60_000,
  outputDir: "../.output/release-results",
  use: { baseURL: "http://localhost:4319", channel: "chromium" },
  webServer: {
    // Not into dist-release: a deployment must never find these addresses there.
    command:
      "pnpm --filter web build:release --outDir dist-e2e && pnpm --filter api exec wrangler dev --config ../web/wrangler.toml --assets ../web/dist-e2e --port 4319",
    cwd: "../..",
    url: "http://localhost:4319",
    env,
    timeout: 120_000,
  },
});
