import { cn } from "../../lib/utils";

const TONES = { danger: "fill-danger", ok: "fill-ok", accent: "fill-band-ink" };
/** With more units than this the gaps would eat the pieces: then it is one bar. */
const MAX_PIECES = 20;
const GAP = 0.08;

/**
 * One piece for each unit. Only a picture: the text next to it says the same. An SVG, because its
 * sizes are attributes and the security policy refuses inline styles.
 */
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
  const rest = tone === "accent" ? "fill-band-line" : "fill-line";
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${max} 1`}
      preserveAspectRatio="none"
      className={cn("block h-3 w-full overflow-hidden rounded-sm", className)}
    >
      {max > MAX_PIECES ? (
        <>
          <rect className={rest} width={max} height="1" />
          <rect className={TONES[tone]} width={Math.min(value, max)} height="1" />
        </>
      ) : (
        Array.from({ length: max }, (_, i) => (
          <rect
            // biome-ignore lint/suspicious/noArrayIndexKey: the pieces are all alike
            key={i}
            className={i < value ? TONES[tone] : rest}
            x={i === 0 ? 0 : i + GAP / 2}
            width={1 - (i === 0 || i === max - 1 ? GAP / 2 : GAP)}
            height="1"
          />
        ))
      )}
    </svg>
  );
}
