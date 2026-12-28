// Relative import on purpose, as in apps/web/vite.config.ts.

import { defineConfig } from "wxt";
import { APP_NAME } from "../../packages/config/src/brand";
import { EXTENSION_KEY } from "../../packages/config/src/extension";
import { requireRelease } from "../../packages/config/src/release";
import { parseOrigins } from "./src/origins";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  // A function, so that the .env files are read before it runs.
  manifest: ({ mode }) => {
    const store = mode === "store";
    if (store || mode === "unpacked") requireRelease("extension", process.env);
    return {
      name: APP_NAME,
      description: "__MSG_description__",
      default_locale: "en",
      // The store gives its own id and refuses a key.
      ...(store ? {} : { key: EXTENSION_KEY }),
      permissions: ["declarativeNetRequest", "tabs", "alarms", "storage", "notifications"],
      host_permissions: ["<all_urls>"],
      incognito: "spanning",
      externally_connectable: { matches: [`${parseOrigins(process.env).app}/*`] },
      web_accessible_resources: [{ resources: ["blocked.html"], matches: ["<all_urls>"] }],
    };
  },
});
