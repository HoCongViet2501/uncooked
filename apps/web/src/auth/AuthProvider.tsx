import type { Session } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useServices } from "../app/services";
import type { MeResponse } from "../lib/api";

import { ApiError } from "../lib/api";
import { browserStorage } from "../lib/storage";
import { clearDrafts } from "../pages/task/draft";

type Auth = {
  /** undefined until the stored session (or the sign-in redirect) has been read. */
  session: Session | null | undefined;
  me: MeResponse | undefined;
  meFailed: boolean;
  refreshMe: () => Promise<void>;
  signOut: () => Promise<void>;
  /** The server said that the account is gone (ACC-03); true until somebody signs in. */
  gone: boolean;
  /** After such an answer: this browser forgets the account too. */
  forget: () => Promise<void>;
};

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { supabase, api, extension } = useServices();
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, [supabase]);

  const userId = session?.user.id;
  const me = useQuery({
    queryKey: ["me", userId],
    queryFn: () => api.getMe(),
    enabled: userId !== undefined,
    // Client errors (no profile, revoked session) will not fix themselves; only retry the rest.
    retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 1,
  });

  // A revoked or deleted session: the API refuses the token, so sign out instead of getting stuck.
  const unauthorized = me.error instanceof ApiError && me.error.status === 401;
  const deleted = me.error instanceof ApiError && me.error.code === "USER_GONE";
  const forget = useCallback(async () => {
    setGone(true);
    // It is refused as well, and opens everything (EXT-10).
    void extension.sync();
    // Only here: the server knows no session of this user any more.
    await supabase.auth.signOut({ scope: "local" });
    queryClient.clear();
    clearDrafts(browserStorage());
  }, [extension, queryClient, supabase]);
  useEffect(() => {
    if (deleted) void forget();
    else if (unauthorized) void supabase.auth.signOut();
  }, [deleted, forget, unauthorized, supabase]);

  const value = useMemo<Auth>(
    () => ({
      session,
      me: me.data,
      // A failed refresh keeps what is known, and with it the page and what is typed there.
      meFailed: me.isError && me.data === undefined,
      refreshMe: () => queryClient.invalidateQueries({ queryKey: ["me"] }),
      signOut: async () => {
        await supabase.auth.signOut();
        queryClient.clear();
        // Someone else may use this browser next. A session that ran out keeps the drafts.
        clearDrafts(browserStorage());
      },
      gone: gone && session === null,
      forget,
    }),
    [session, me.data, me.isError, queryClient, supabase, gone, forget],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): Auth {
  const value = useContext(AuthContext);
  if (value === null) throw new Error("useAuth outside AuthProvider");
  return value;
}
