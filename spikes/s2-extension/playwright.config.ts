import { defineConfig } from "@playwright/test";

export const config = defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  timeout: 30_000,
  workers: 1,
  reporter: "list",
});

// Playwright requires a default export for its config file.
export default config;
