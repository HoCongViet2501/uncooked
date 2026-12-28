import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  // One browser with one extension: the tests run in order.
  workers: 1,
  fullyParallel: false,
  timeout: 30_000,
  outputDir: ".output/e2e-results",
});
