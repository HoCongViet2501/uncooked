import { APP_NAME } from "@repo/config";
import { defineConfig } from "wxt";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  manifest: {
    name: APP_NAME,
  },
});
