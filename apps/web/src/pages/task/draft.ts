import { z } from "zod";

const Draft = z.object({ text: z.string(), pasted: z.number() });
export type Draft = z.output<typeof Draft>;
const EMPTY: Draft = { text: "", pasted: 0 };
const PREFIX = "draft:";
export const draftKey = (taskId: string) => `${PREFIX}${taskId}`;

/** The text of a task as it was left, also after a reload, a failed request or a failed attempt. */
export function loadDraft(storage: Pick<Storage, "getItem"> | null, taskId: string): Draft {
  try {
    const saved = Draft.safeParse(JSON.parse(storage?.getItem(draftKey(taskId)) ?? "null"));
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
    storage?.setItem(draftKey(taskId), JSON.stringify(draft));
  } catch {
    // Storage may be full or blocked; the text still lives on the page.
  }
}

export function clearDraft(storage: Pick<Storage, "removeItem"> | null, taskId: string): void {
  try {
    storage?.removeItem(draftKey(taskId));
  } catch {
    // Blocked storage has nothing to clear.
  }
}

export function clearDrafts(storage: Storage | null): void {
  try {
    const keys = Array.from({ length: storage?.length ?? 0 }, (_, i) => storage?.key(i) ?? "");
    for (const key of keys) if (key.startsWith(PREFIX)) storage?.removeItem(key);
  } catch {
    // Blocked storage has nothing to clear.
  }
}
