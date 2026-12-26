import type { Locale } from "@repo/config";

export const LANGUAGE: Record<Locale, string> = {
  vi: "Vietnamese (with full diacritics)",
  en: "English",
};

/** Neutralise tags so user text cannot close or open a data block. */
export function data(text: string): string {
  return text.replace(/[<>]/g, (c) => (c === "<" ? "‹" : "›"));
}
