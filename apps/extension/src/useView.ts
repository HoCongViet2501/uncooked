import { DEFAULT_LOCALE } from "@repo/config";
import { useEffect, useState } from "react";
import type { View } from "./schemas";

export type Ask = (host: string | null, fresh: boolean) => Promise<View>;
const EVERY_MS = 15_000;

/** What is known now, then what the server says, then again every few seconds. */
export function useView(ask: Ask, host: string | null): View | null {
  const [view, setView] = useState<View | null>(null);
  useEffect(() => {
    let open = true;
    const show = async (fresh: boolean) => {
      const next = await ask(host, fresh).catch(() => null);
      if (open && next !== null) setView(next);
    };
    void show(false).then(() => show(true));
    const timer = setInterval(() => void show(false), EVERY_MS);
    return () => {
      open = false;
      clearInterval(timer);
    };
  }, [ask, host]);
  // For screen readers.
  const lang = view?.locale ?? DEFAULT_LOCALE;
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  return view;
}
