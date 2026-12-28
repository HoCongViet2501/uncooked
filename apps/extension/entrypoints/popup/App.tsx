import { APP_NAME } from "@repo/config";
import { Status } from "../../src/Status";
import { type Ask, useView } from "../../src/useView";

export function App({ ask, appOrigin }: { ask: Ask; appOrigin: string }) {
  const view = useView(ask, null);
  return (
    <main className="popup">
      <h1>{APP_NAME}</h1>
      {view === null ? null : <Status view={view} appOrigin={appOrigin} />}
    </main>
  );
}
