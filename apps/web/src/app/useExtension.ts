import { useCallback, useEffect, useRef, useState } from "react";
import { connectExtension, isConnected } from "../lib/extension";
import { useServices } from "./services";

export type ExtensionProblem = "missing" | "incognito" | null;

/**
 * Under a contract the extension of this browser belongs to the user who is signed in (EXT-01).
 * Returns what keeps it from blocking here (SIG-10).
 */
export function useExtension(userId: string | undefined): ExtensionProblem {
  const { api, extension } = useServices();
  const [problem, setProblem] = useState<ExtensionProblem>(null);
  const asked = useRef<string>(undefined);

  const check = useCallback(
    async (id: string, back: boolean) => {
      let hello = back ? await extension.hello() : null;
      // Connecting asks the server, so coming back to the page does it only when there is a need.
      if (hello === null || !isConnected(hello, id)) {
        // It is tried again the next time the app opens.
        await connectExtension(extension, api.connectDevice, id).catch(() => undefined);
        hello = await extension.hello();
      }
      if (hello === null) setProblem(extension.installable() ? "missing" : null);
      else setProblem(hello.incognitoAllowed ? null : "incognito");
    },
    [api, extension],
  );
  useEffect(() => {
    if (userId === undefined || asked.current === userId) return;
    asked.current = userId;
    void check(userId, false);
  }, [check, userId]);
  // The user comes back from installing it or from its settings.
  useEffect(() => {
    if (userId === undefined || problem === null) return;
    const again = () => void check(userId, true);
    window.addEventListener("focus", again);
    return () => window.removeEventListener("focus", again);
  }, [check, problem, userId]);
  return problem;
}
