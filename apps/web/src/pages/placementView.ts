import { z } from "zod";
import type { PlacementView } from "../lib/api";

/** "m:ss" for the clock. */
export function formatClock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Seconds left now, from what the server said when the page received it (own clock may be off). */
export function secondsUntil(
  from: { secondsLeft: number; receivedAt: number },
  now: number,
): number {
  return Math.max(0, Math.ceil(from.secondsLeft - (now - from.receivedAt) / 1000));
}

type Answers = (number | null)[];
// With the prefix of the drafts, so that signing out clears it as well.
const KEY = "draft:placement";
const Saved = z.object({ id: z.string(), answers: z.array(z.number().nullable()) });

/**
 * The saved answers of this test, else `own`. Every tab saves each choice, so a reload, a closed
 * tab or a second tab never hands in older answers (ONB-08).
 */
export function latestAnswers(
  storage: Pick<Storage, "getItem">,
  testId: string,
  own: Answers,
): Answers {
  try {
    const saved = Saved.safeParse(JSON.parse(storage.getItem(KEY) ?? "null"));
    if (saved.success && saved.data.id === testId && saved.data.answers.length === own.length)
      return saved.data.answers;
  } catch {
    // Unreadable storage: this tab's own answers are all there is.
  }
  return own;
}

export function saveAnswers(
  storage: Pick<Storage, "setItem">,
  testId: string,
  answers: Answers,
): void {
  try {
    storage.setItem(KEY, JSON.stringify({ id: testId, answers }));
  } catch {
    // Storage may be full or blocked; the answers still live on the page.
  }
}

/** Time is up: hand in once, but not beside a submit that is still running. */
export function shouldHandIn(state: { left: number; busy: boolean; sent: boolean }): boolean {
  return state.left === 0 && !state.busy && !state.sent;
}

/** What to explain on the page: nothing beside a result, and why a running test disappeared. */
export function shownError(
  view: Pick<PlacementView, "expired" | "result">,
  error: string | null,
): string | null {
  if (view.result !== null) return null;
  return error ?? (view.expired ? "PLACEMENT_EXPIRED" : null);
}
