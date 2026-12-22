import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
// Relative import on purpose: Vite's default config loader inlines relative files but
// externalizes workspace packages, and Node cannot load @repo/config's extensionless TS imports.
import { APP_NAME } from "../../packages/config/src/brand";

/** Fill %APP_NAME% in index.html from @repo/config so the name is never hard-coded. */
function appName(): Plugin {
  return {
    name: "app-name",
    transformIndexHtml: (html) => html.replaceAll("%APP_NAME%", APP_NAME),
  };
}

// The router plugin must come before the React plugin.
export default defineConfig({
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    appName(),
  ],
});
