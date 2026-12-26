import type { Locale } from "@repo/config";

export const LANGUAGE: Record<Locale, string> = {
  vi: "Vietnamese (with full diacritics)",
  en: "English",
};

/**
 * Last line of every prompt, in the output language itself. Without it Flash-Lite dropped the
 * Vietnamese diacritics in 8 of 10 roadmaps (measured 2026-12-26).
 */
export const LANGUAGE_REMINDER: Record<Locale, string> = {
  vi: "Viết mọi trường bằng tiếng Việt có dấu đầy đủ.",
  en: "Write every field in English.",
};

/** Neutralise tags so user text cannot close or open a data block. */
export function data(text: string): string {
  return text.replace(/[<>]/g, (c) => (c === "<" ? "‹" : "›"));
}
