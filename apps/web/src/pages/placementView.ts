import { z } from "zod";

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
const KEY = "placement-answers";
const Saved = z.object({ id: z.string(), answers: z.array(z.number().nullable()) });

/** Answers typed so far, so a reload or a closed tab does not lose them (ONB-08). */
export function loadAnswers(
  storage: Pick<Storage, "getItem">,
  testId: string,
  count: number,
): Answers {
  try {
    const saved = Saved.safeParse(JSON.parse(storage.getItem(KEY) ?? "null"));
    if (saved.success && saved.data.id === testId && saved.data.answers.length === count)
      return saved.data.answers;
  } catch {
    // Unreadable storage: start blank.
  }
  return Array.from({ length: count }, () => null);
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
