import { Status, translator } from "./Status";
import { type Ask, useView } from "./useView";

const HOST = /^(?=.{1,253}$)[a-z0-9-]+(\.[a-z0-9-]+)*(:\d{1,5})?$/i;

/** Any page can open this one with any text; only a host is shown (EXT-09). */
export function blockedHost(search: string): string | null {
  // "youtube.com." is the same site.
  const host = new URLSearchParams(search).get("d")?.replace(/\.(?=:|$)/, "") ?? null;
  return host !== null && HOST.test(host) ? host : null;
}

export function BlockedPage(props: { host: string | null; ask: Ask; appOrigin: string }) {
  const { host, ask, appOrigin } = props;
  // Rules and lists know no ports.
  const view = useView(ask, host?.split(":")[0] ?? null);
  if (view === null) return null;
  const t = translator(view.locale);
  return (
    <main className="page">
      {host === null ? null : view.hostBlocked ? (
        <h1>{t("ext.blocked.title", { host })}</h1>
      ) : (
        <>
          <h1>{t("ext.blocked.open", { host })}</h1>
          <p>
            <a href={`https://${host}/`} rel="noreferrer">
              {t("ext.blocked.goto", { host })}
            </a>
          </p>
        </>
      )}
      <Status view={view} appOrigin={appOrigin} />
    </main>
  );
}
