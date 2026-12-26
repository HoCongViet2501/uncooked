import { createClient } from "@supabase/supabase-js";

/** Browser client with the public anon key; RLS limits it to reading the user's own rows. */
export function createBrowserClient(url: string, anonKey: string) {
  return createClient(url, anonKey, {
    auth: { flowType: "pkce", persistSession: true, detectSessionInUrl: true },
  });
}
export type BrowserClient = ReturnType<typeof createBrowserClient>;
