// First: it has to run before any schema is made.
import "./zod";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ServicesProvider } from "./app/services";
import { AuthProvider } from "./auth/AuthProvider";
import { parseWebEnv } from "./env";
import { I18nProvider, storedLocale } from "./i18n/I18nProvider";
import { createApiClient } from "./lib/api";
import { createExtension } from "./lib/extension";
import { createBrowserClient } from "./lib/supabase";
import { routeTree } from "./routeTree.gen";
import "./styles.css";

const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const config = parseWebEnv(import.meta.env);
const supabase = createBrowserClient(config.VITE_SUPABASE_URL, config.VITE_SUPABASE_ANON_KEY);
const api = createApiClient(config.VITE_API_ORIGIN, async () => {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
});
const extension = createExtension(config.VITE_EXTENSION_ID);
const queryClient = new QueryClient();

const root = document.getElementById("root");
if (!root) throw new Error("#root not found");

createRoot(root).render(
  <StrictMode>
    <ServicesProvider value={{ config, supabase, api, extension }}>
      <QueryClientProvider client={queryClient}>
        <I18nProvider initialLocale={storedLocale(localStorage)}>
          <AuthProvider>
            <RouterProvider router={router} />
          </AuthProvider>
        </I18nProvider>
      </QueryClientProvider>
    </ServicesProvider>
  </StrictMode>,
);
