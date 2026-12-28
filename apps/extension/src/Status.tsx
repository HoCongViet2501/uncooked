import { APP_NAME, DEFAULT_LOCALE, type Locale } from "@repo/config";
import { t as translate, type UiKey } from "@repo/voice";
import type { View } from "./schemas";

export type T = (key: UiKey, params?: Record<string, string | number>) => string;
export const translator =
  (locale: Locale | null): T =>
  (key, params) =>
    translate(locale ?? DEFAULT_LOCALE, key, params);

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

/** Status, work and minutes: the same on the blocked page and in the popup (EXT-09). */
export function Status({ view, appOrigin }: { view: View; appOrigin: string }) {
  const t = translator(view.locale);
  if (!view.connected)
    return (
      <>
        <p>{t("ext.notConnected", { app: APP_NAME })}</p>
        <a href={`${appOrigin}/app`} target="_blank" rel="noreferrer">
          {t("ext.openApp", { app: APP_NAME })}
        </a>
      </>
    );
  const { board, endsAt, tz, status } = view;
  const locked = status !== "FREE" && status !== "BUDGET" && status !== "EMERGENCY";
  return (
    <>
      <p className="status">
        {t(`ext.status.${status}`)}
        {endsAt !== null && tz !== null
          ? ` ${t("ext.until", { time: untilText(endsAt, tz, view.locale, view.now) })}`
          : null}
      </p>
      <ul>
        {board === null ? null : (
          <>
            <li>{t("ext.done", { done: board.done, quota: board.quota })}</li>
            <li>{t("ext.debts", { count: board.debts })}</li>
          </>
        )}
        <li>{t("ext.used", { used: view.usedMin, budget: view.budgetMin })}</li>
      </ul>
      {board?.next == null ? null : (
        <p>{t("ext.next", { title: board.next.title, minutes: board.next.timeboxMin })}</p>
      )}
      <nav>
        <a className="main" href={`${appOrigin}/app`} target="_blank" rel="noreferrer">
          {t("ext.board")}
        </a>
        {locked ? (
          <a href={`${appOrigin}/app/unlock`} target="_blank" rel="noreferrer">
            {t("ext.unlock")}
          </a>
        ) : null}
      </nav>
      {view.incognitoAllowed ? null : <p role="alert">{t("ext.incognito")}</p>}
    </>
  );
}
