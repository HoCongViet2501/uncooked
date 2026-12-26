import type { Locale } from "@repo/config";

/** "2026-12-07" as the user reads it. A plain date has no time zone, so none may shift it. */
export function formatDate(locale: Locale, date: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

/** From one plain date to another, in digits. */
export function formatDateRange(locale: Locale, from: string, to: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).formatRange(new Date(`${from}T00:00:00Z`), new Date(`${to}T00:00:00Z`));
}

/** The time of day of an instant in `timeZone`. */
export function formatTime(locale: Locale, instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).format(new Date(instant));
}

/** An instant in the time zone of the contract, not of the device. */
export function formatInstant(locale: Locale, instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "short",
    timeStyle: "short",
    timeZone,
  }).format(new Date(instant));
}
