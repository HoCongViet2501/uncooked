import { useEffect, useRef } from "react";
import { connectExtension } from "../lib/extension";
import { useServices } from "./services";

/** Under a contract the extension of this browser belongs to the user who is signed in (EXT-01). */
export function useExtension(userId: string | undefined) {
  const { api, extension } = useServices();
  const asked = useRef<string>(undefined);
  useEffect(() => {
    if (userId === undefined || asked.current === userId) return;
    asked.current = userId;
    // It is tried again the next time the app opens.
    connectExtension(extension, api.connectDevice, userId).catch(() => undefined);
  }, [api, extension, userId]);
}
