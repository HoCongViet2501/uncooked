import type { Session } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { useServices } from "../app/services";
import type { MeResponse } from "../lib/api";

type Auth = {
  /** undefined until the stored session (or the sign-in redirect) has been read. */
  session: Session | null | undefined;
  me: MeResponse | undefined;
  meFailed: boolean;
  refreshMe: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { supabase, api } = useServices();
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null | undefined>(undefined);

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
    retry: 1,
  });

  const value = useMemo<Auth>(
    () => ({
      session,
      me: me.data,
      meFailed: me.isError,
      refreshMe: () => queryClient.invalidateQueries({ queryKey: ["me"] }),
      signOut: async () => {
        await supabase.auth.signOut();
        queryClient.clear();
      },
    }),
    [session, me.data, me.isError, queryClient, supabase],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): Auth {
  const value = useContext(AuthContext);
  if (value === null) throw new Error("useAuth outside AuthProvider");
  return value;
}
