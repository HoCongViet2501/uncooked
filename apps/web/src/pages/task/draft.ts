import { z } from "zod";

const Draft = z.object({ text: z.string(), pasted: z.number() });
export type Draft = z.output<typeof Draft>;
const EMPTY: Draft = { text: "", pasted: 0 };
const key = (taskId: string) => `draft:${taskId}`;

/** The text of a task as it was left, also after a reload, a failed request or a failed attempt. */
export function loadDraft(storage: Pick<Storage, "getItem"> | null, taskId: string): Draft {
  try {
    const saved = Draft.safeParse(JSON.parse(storage?.getItem(key(taskId)) ?? "null"));
    return saved.success ? saved.data : EMPTY;
  } catch {
    return EMPTY;
  }
}

export function saveDraft(
  storage: Pick<Storage, "setItem"> | null,
  taskId: string,
  draft: Draft,
): void {
  try {
    storage?.setItem(key(taskId), JSON.stringify(draft));
  } catch {
    // Storage may be full or blocked; the text still lives on the page.
  }
}

export function clearDraft(storage: Pick<Storage, "removeItem"> | null, taskId: string): void {
  try {
    storage?.removeItem(key(taskId));
  } catch {
    // Blocked storage has nothing to clear.
  }
}
