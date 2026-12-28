import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useServices } from "../app/services";
import { useAuth } from "../auth/AuthProvider";
import { ApiError } from "../lib/api";
import { ExitPage } from "../pages/ExitPage";

/** What newDeviceToken of the API makes; anything else is not even sent (OUT-05). */
const TOKEN = /^#t=([\w-]{43})$/;

function Exit() {
  const { api } = useServices();
  const { refreshMe } = useAuth();
  const navigate = useNavigate();
  // Kept here, because the address loses it.
  const [token] = useState(() => TOKEN.exec(location.hash)?.[1] ?? null);
  const lost = useRef(false);
  const told = useRef(false);
  // The token works once, so the answer is never asked for again: not by a second render, not when
  // the tab comes back.
  const leave = useQuery({
    queryKey: ["leave", token],
    queryFn: async () => {
      try {
        const answer = await api.leave(token ?? "");
        // It took the token before, and what it answered then is lost.
        return lost.current && answer.result === "none" ? ({ result: "lost" } as const) : answer;
      } catch (error) {
        lost.current ||= !(error instanceof ApiError);
        throw error;
      }
    },
    enabled: token !== null,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: (count, error) => !(error instanceof ApiError) && count < 2,
  });
  const answered = leave.data !== undefined;
  useEffect(() => {
    // Once: refreshMe is another function each time the profile is loaded or fails.
    if (!answered || told.current) return;
    told.current = true;
    void navigate({ to: "/exit", hash: "", replace: true });
    void refreshMe();
  }, [answered, navigate, refreshMe]);

  if (token === null) return <ExitPage answer={{ result: "none" }} onRetry={() => {}} />;
  return (
    <ExitPage
      answer={leave.data ?? (leave.isError && !leave.isFetching ? "failed" : null)}
      onRetry={() => void leave.refetch()}
    />
  );
}

export const Route = createFileRoute("/exit")({ component: Exit });
