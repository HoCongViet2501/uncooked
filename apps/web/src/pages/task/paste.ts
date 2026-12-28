const lines = (s: string) => s.replaceAll("\r\n", "\n");

/**
 * Text that arrives by paste or drop (VER-03). `own` is what was last copied, cut or dragged inside
 * the editor itself: moving one's own text is not pasting. Typing, also through an input method for
 * Vietnamese, never comes here.
 */
export function insertText(
  text: string,
  pasted: number,
  { max, own }: { max: number; own: string },
): { allowed: boolean; pasted: number } {
  if (own !== "" && lines(text) === lines(own)) return { allowed: true, pasted };
  const total = pasted + text.length;
  return total > max ? { allowed: false, pasted } : { allowed: true, pasted: total };
}

/** Pasted text that was undone or deleted is gone, so there cannot be more of it than text. */
export const reportedPaste = (text: string, pasted: number): number =>
  Math.min(pasted, text.length);
