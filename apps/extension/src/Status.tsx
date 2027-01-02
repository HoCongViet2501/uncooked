import { APP_NAME, DEFAULT_LOCALE, type Locale } from "@repo/config";
import { t as translate, type UiKey } from "@repo/voice";
import type { View } from "./schemas";
import { untilText } from "./until";

export type T = (key: UiKey, params?: Record<string, string | number>) => string;
export const translator =
  (locale: Locale | null): T =>
  (key, params) =>
    translate(locale ?? DEFAULT_LOCALE, key, params);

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
      <p className={locked ? "status locked" : "status"}>
        {t(`ext.status.${status}`)}
        {endsAt !== null && tz !== null
          ? ` ${t("ext.until", { time: untilText(endsAt, tz, view.locale, view.now) })}`
          : null}
      </p>
      <div className="rail" />
      <div className="slip">
        {board?.next == null ? null : (
          <p className="next">
            {t("ext.next", { title: board.next.title, minutes: board.next.timeboxMin })}
          </p>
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
      </div>
      <ul>
        {board === null ? null : (
          <>
            <li>{t("ext.done", { done: board.done, quota: board.quota })}</li>
            <li className={board.debts > 0 ? "debt" : undefined}>
              {t("ext.debts", { count: board.debts })}
            </li>
          </>
        )}
        <li>{t("ext.used", { used: view.usedMin, budget: view.budgetMin })}</li>
      </ul>
      {view.incognitoAllowed ? null : <p role="alert">{t("ext.incognito")}</p>}
    </>
  );
}
