import { GRADING } from "@repo/config";
import { countWords } from "@repo/core";
import { type DragEvent, useEffect, useRef, useState } from "react";
import { Label } from "../../components/ui/label";
import { useI18n } from "../../i18n/I18nProvider";
import type { Draft } from "./draft";
import { insertText, reportedPaste } from "./paste";

type Props = {
  draft: Draft;
  rule: { minWords: number; maxPasteChars: number };
  disabled: boolean;
  onChange: (draft: Draft) => void;
};

/** The place to write in: counts words, and stops text that comes from elsewhere (VER-03). */
export function TextEditor({ draft, rule, disabled, onChange }: Props) {
  const { t } = useI18n();
  const own = useRef("");
  const field = useRef<HTMLTextAreaElement>(null);
  const [blocked, setBlocked] = useState<number | null>(null);
  // The browser changes the text after the paste event, so the count waits here for onChange.
  const pasted = useRef(draft.pasted);
  // Another tab may have written it.
  useEffect(() => {
    pasted.current = draft.pasted;
  }, [draft.pasted]);

  const selected = () => {
    const { value = "", selectionStart = 0, selectionEnd = 0 } = field.current ?? {};
    return value.slice(selectionStart, selectionEnd);
  };
  const remember = () => {
    own.current = selected() || own.current;
  };
  /** True if the text may go in. */
  function take(text: string): boolean {
    const result = insertText(text, reportedPaste(draft.text, pasted.current), {
      max: rule.maxPasteChars,
      own: own.current,
    });
    pasted.current = result.pasted;
    setBlocked(result.allowed ? null : text.length);
    return result.allowed;
  }
  function drop(e: DragEvent) {
    if (!take(e.dataTransfer.getData("text"))) e.preventDefault();
  }
  const used = reportedPaste(draft.text, draft.pasted);

  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor="work-text">{t("task.text.label")}</Label>
      <textarea
        id="work-text"
        ref={field}
        className="min-h-64 w-full rounded-md border border-neutral-300 p-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
        maxLength={GRADING.TEXT_MAX_CHARS}
        value={draft.text}
        disabled={disabled}
        onCopy={remember}
        onCut={remember}
        onDragStart={remember}
        onDrop={drop}
        onPaste={(e) => {
          if (!take(e.clipboardData.getData("text"))) e.preventDefault();
        }}
        onChange={(e) => {
          const text = e.target.value;
          pasted.current = reportedPaste(text, pasted.current);
          onChange({ text, pasted: pasted.current });
        }}
      />
      <p className="text-neutral-600 text-sm tabular-nums">
        {t("task.text.count", { words: countWords(draft.text), min: rule.minWords })}
        {" · "}
        {t("task.text.pasteRule", { max: rule.maxPasteChars, used })}
      </p>
      {blocked !== null && (
        <p role="alert" className="text-red-700 text-sm">
          {t("task.text.pasteBlocked", { chars: blocked })}
        </p>
      )}
      <p className="text-neutral-600 text-sm">{t("task.text.saved")}</p>
    </div>
  );
}
