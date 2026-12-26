import { useEffect, useState } from "react";
import { secondsUntil } from "./placementView";

const TICK_MS = 1000;

/**
 * Counts down from what the server said when the page received it. Two clocks are read: the one of
 * the device goes on while it sleeps, the steady one cannot be set back. The larger time counts.
 */
export function useSecondsLeft(secondsLeft: number, receivedAt: number, now: () => number): number {
  const read = () => ({ wall: now(), steady: performance.now() });
  const [time, setTime] = useState(read);
  const [start, setStart] = useState({ receivedAt, ...time });
  if (start.receivedAt !== receivedAt) setStart({ receivedAt, ...read() });
  useEffect(() => {
    const timer = setInterval(() => setTime({ wall: now(), steady: performance.now() }), TICK_MS);
    return () => clearInterval(timer);
  }, [now]);
  const steady = Math.max(start.wall, receivedAt) + time.steady - start.steady;
  return secondsUntil({ secondsLeft, receivedAt }, Math.max(time.wall, steady, receivedAt));
}
