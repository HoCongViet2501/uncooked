import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";
// Relative import on purpose: Vite's default config loader inlines relative files but
// externalizes workspace packages, and Node cannot load @repo/config's extensionless TS imports.
import { APP_NAME } from "../../packages/config/src/brand";
import { requireRelease, webHeaders } from "../../packages/config/src/release";

/** Fill %APP_NAME% in index.html from @repo/config so the name is never hard-coded. */
function appName(): Plugin {
  return {
    name: "app-name",
    transformIndexHtml: (html) => html.replaceAll("%APP_NAME%", APP_NAME),
  };
}

/** `vite build --mode release`: refuses the addresses of a developer and adds the headers. */
function release(env: Record<string, string>): Plugin {
  return {
    name: "release",
    buildStart: () => requireRelease("web", env),
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "_headers", source: webHeaders(env) });
    },
  };
}

export default defineConfig(({ mode }) => ({
  // Its own folder, the only one that wrangler.toml deploys.
  ...(mode === "release" ? { build: { outDir: "dist-release" } } : {}),
  plugins: [
    // The router plugin must come before the React plugin.
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    appName(),
    ...(mode === "release" ? [release(loadEnv(mode, import.meta.dirname, "VITE_"))] : []),
  ],
}));
