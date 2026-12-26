import { createContext, type ReactNode, useContext } from "react";
import type { WebConfig } from "../env";
import type { ApiClient } from "../lib/api";
import type { Extension } from "../lib/extension";
import type { BrowserClient } from "../lib/supabase";

export type Services = {
  config: WebConfig;
  supabase: BrowserClient;
  api: ApiClient;
  extension: Extension;
};

const ServicesContext = createContext<Services | null>(null);

export function ServicesProvider({ value, children }: { value: Services; children: ReactNode }) {
  return <ServicesContext.Provider value={value}>{children}</ServicesContext.Provider>;
}

export function useServices(): Services {
  const value = useContext(ServicesContext);
  if (value === null) throw new Error("useServices outside ServicesProvider");
  return value;
}
