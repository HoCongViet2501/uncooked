import { cn } from "../../lib/utils";

const TONES = { danger: "bg-danger", ok: "bg-ok", accent: "bg-band-ink" };

/** One piece for each unit. Only a picture: the text next to it says the same. */
export function Meter({
  value,
  max,
  tone,
  className,
}: {
  value: number;
  max: number;
  tone: keyof typeof TONES;
  className?: string;
}) {
  return (
    <span aria-hidden="true" className={cn("flex h-3 gap-1", className)}>
      {Array.from({ length: max }, (_, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: the pieces are all alike
          key={i}
          className={cn(
            "min-w-0 flex-1 rounded-sm",
            i < value ? TONES[tone] : tone === "accent" ? "bg-band-line" : "bg-line",
          )}
        />
      ))}
    </span>
  );
}
