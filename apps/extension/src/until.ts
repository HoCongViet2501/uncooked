import { DEFAULT_LOCALE, type Locale } from "@repo/config";

/** When the lock ends, in the time zone of the contract, with the day if it is not today. */
export function untilText(endsAt: string, tz: string, locale: Locale | null, now: string): string {
  const lang = locale ?? DEFAULT_LOCALE;
  const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: tz });
  const end = new Date(endsAt);
  return end.toLocaleString(lang, {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    ...(day(end) === day(new Date(now)) ? {} : { day: "2-digit", month: "2-digit" }),
  });
}
