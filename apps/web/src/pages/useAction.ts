import { useState } from "react";
import { ApiError } from "../lib/api";

/** Runs one user action at a time and keeps the server's error code for the form to explain. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(action: () => Promise<void>): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (e) {
      setError(e instanceof ApiError ? e.code : "UNKNOWN");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}
