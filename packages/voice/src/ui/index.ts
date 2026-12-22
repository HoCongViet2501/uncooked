import type { Locale } from "@repo/config";
import { en } from "./en";
import { type UiKey, vi } from "./vi";

export type { UiKey };

const CATALOGS: Record<Locale, Record<UiKey, string>> = { vi, en };

/** Look up a UI string and fill {placeholders}; unknown placeholders are left as they are. */
export function t(
  locale: Locale,
  key: UiKey,
  params: Record<string, string | number> = {},
): string {
  return CATALOGS[locale][key].replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}
