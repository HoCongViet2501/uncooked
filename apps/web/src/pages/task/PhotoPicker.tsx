import { useEffect, useRef, useState } from "react";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { useI18n } from "../../i18n/I18nProvider";
import { preparePhoto } from "./photo";

type Props = {
  code: string | null;
  photo: Blob | null;
  disabled: boolean;
  onChange: (photo: Blob | null) => void;
};

/** A photo of the paper with the code of this session on it (VER-04). */
export function PhotoPicker({ code, photo, disabled, onChange }: Props) {
  const { t } = useI18n();
  const [state, setState] = useState<"idle" | "preparing" | "unreadable">("idle");
  const picks = useRef(0);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (photo === null) return setPreview(null);
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  async function choose(file: File | undefined) {
    if (file === undefined) return;
    picks.current += 1;
    const pick = picks.current;
    onChange(null);
    setState("preparing");
    const small = await preparePhoto(file);
    // Another photo was chosen meanwhile.
    if (pick !== picks.current) return;
    setState(small === null ? "unreadable" : "idle");
    onChange(small);
  }

  return (
    <div className="flex flex-col gap-2">
      {code !== null && <p className="font-medium">{t("task.photo.code", { code })}</p>}
      <Label htmlFor="work-photo">{t("task.photo.label")}</Label>
      <Input
        id="work-photo"
        type="file"
        accept="image/*"
        className="h-auto py-2"
        disabled={disabled}
        // Choosing the same file again counts as a choice.
        onClick={(e) => {
          e.currentTarget.value = "";
        }}
        onChange={(e) => void choose(e.target.files?.[0])}
      />
      <p className="text-neutral-600 text-sm">{t("task.photo.hint")}</p>
      {state === "preparing" && (
        <p role="status" className="text-neutral-600 text-sm">
          {t("task.photo.preparing")}
        </p>
      )}
      {state === "unreadable" && (
        <p role="alert" className="text-red-700 text-sm">
          {t("task.photo.unreadable")}
        </p>
      )}
      {preview !== null && (
        <img
          src={preview}
          alt={t("task.photo.preview")}
          className="max-h-96 rounded-md border border-neutral-200 object-contain"
        />
      )}
    </div>
  );
}
