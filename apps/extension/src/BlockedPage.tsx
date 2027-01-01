import { APP_NAME } from "@repo/config";
import { Status, translator } from "./Status";
import { type Ask, useView } from "./useView";

export function BlockedPage(props: { host: string | null; ask: Ask; appOrigin: string }) {
  const { host, ask, appOrigin } = props;
  // Rules and lists know no ports.
  const view = useView(ask, host?.split(":")[0] ?? null);
  if (view === null) return null;
  const t = translator(view.locale);
  return (
    <main className="page">
      <p className="wordmark">{APP_NAME}</p>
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
