import { defineConfig } from "vitest/config";

export const config = defineConfig({
  test: {
    include: ["**/*.test.ts"],
    exclude: ["node_modules/**", ".wrangler/**"],
    passWithNoTests: true,
  },
});

// Vitest requires a default export for its config file.
export default config;
