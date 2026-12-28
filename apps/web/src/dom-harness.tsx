import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { expect, vi } from "vitest";
import { type Services, ServicesProvider } from "./app/services";
import { AuthProvider } from "./auth/AuthProvider";
import { I18nProvider } from "./i18n/I18nProvider";
import { createApiClient } from "./lib/api";
import type { Extension } from "./lib/extension";
import { routeTree } from "./routeTree.gen";

// The pages compare the zone of the device with the profile (TZ-03), so every machine that runs the
// tests has to be in the same one.
vi.stubEnv("TZ", "Asia/Ho_Chi_Minh");

/** For jsdom tests: the real router, guard and pages against a small fake API. */
type Api = (url: string, init?: RequestInit) => Promise<Response>;

export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** A browser without the extension. */
const NO_EXTENSION: Extension = {
  hello: async () => null,
  connect: async () => false,
  sync: async () => true,
  installable: () => false,
};

export function browser(
  api: Api,
  storage: object = {},
  extension = NO_EXTENSION,
  config: object = {},
) {
  const navigations: string[] = [];
  const queries = new QueryClient();
  window.scrollTo = () => {};
  document.body.innerHTML = '<div id="root"></div>';
  const root: Root = createRoot(document.getElementById("root") as HTMLElement);

  function open(path: string, signedIn = true) {
    history.replaceState(null, "", path);
    const router = createRouter({ routeTree });
    router.subscribe("onBeforeNavigate", (e) => {
      navigations.push(e.toLocation.pathname);
      // A redirect loop would otherwise run until the process is out of memory.
      if (navigations.length > 30) root.unmount();
    });
    const listeners = new Set<(event: string, next: null) => void>();
    const session = signedIn ? { user: { id: "u" }, access_token: "t" } : null;
    const supabase = {
      auth: {
        getSession: async () => ({ data: { session } }),
        onAuthStateChange: (listener: (event: string, next: null) => void) => {
          listeners.add(listener);
          return { data: { subscription: { unsubscribe: () => listeners.delete(listener) } } };
        },
        signOut: async () => {
          for (const tell of listeners) tell("SIGNED_OUT", null);
        },
      },
      storage,
    };
    const services = {
      config,
      supabase,
      extension,
      api: createApiClient("http://api", async () => "t", api as typeof fetch),
    } as unknown as Services;
    root.render(
      <StrictMode>
        <ServicesProvider value={services}>
          <QueryClientProvider client={queries}>
            <I18nProvider initialLocale="en">
              <AuthProvider>
                <RouterProvider router={router} />
              </AuthProvider>
            </I18nProvider>
          </QueryClientProvider>
        </ServicesProvider>
      </StrictMode>,
    );
  }
  return { open, navigations, queries, close: () => root.unmount() };
}

export const text = () => document.body.textContent ?? "";
/** Returns as soon as the text is there; the limit only has to be enough for a slow machine in CI. */
export const see = (part: string, timeout = 10_000) =>
  vi.waitFor(() => expect(text()).toContain(part), { timeout });
export function button(name: string): HTMLButtonElement {
  const found = [...document.querySelectorAll("button")].find((b) => b.textContent === name);
  if (found === undefined) throw new Error(`no button ${name} in: ${text()}`);
  return found;
}
export function type(id: string, value: string) {
  const field = document.getElementById(id) as HTMLTextAreaElement | HTMLInputElement;
  const setValue = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")?.set;
  setValue?.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}
export const settle = () => new Promise((r) => setTimeout(r, 200));
