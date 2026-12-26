import { useEffect, useState } from "react";
import { secondsUntil } from "./placementView";

const TICK_MS = 1000;

/** Counts down from what the server said when the page received it. */
export function useSecondsLeft(secondsLeft: number, receivedAt: number, now: () => number): number {
  const [time, setTime] = useState(now);
  useEffect(() => {
    const timer = setInterval(() => setTime(now()), TICK_MS);
    return () => clearInterval(timer);
  }, [now]);
  return secondsUntil({ secondsLeft, receivedAt }, Math.max(time, receivedAt));
}
