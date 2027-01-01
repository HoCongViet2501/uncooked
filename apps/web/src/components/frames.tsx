import { APP_NAME, APP_TAGLINE } from "@repo/config";
import type { ReactNode } from "react";
import { useI18n } from "../i18n/I18nProvider";
import { cn } from "../lib/utils";
import { Meter } from "./ui/meter";

/** From choosing a playbook to the signature. */
const ONBOARDING_STEPS = 7;

export const TEXT_LINK = "text-muted text-sm underline underline-offset-4 hover:text-ink";

export function Wordmark({ className }: { className?: string | undefined }) {
  return <span className={cn("wordmark", className)}>{APP_NAME}</span>;
}

type OnboardingProps = {
  step: number;
  title: string;
  hint?: string;
  back?: { href: string; label: string };
  children: ReactNode;
};

/** Every onboarding page (plan §7): where the user is, the way back, and the page itself. */
export function OnboardingFrame({ step, title, hint, back, children }: OnboardingProps) {
  const { t } = useI18n();
  return (
    <div className="min-h-dvh pb-12">
      <div className="bg-band text-band-ink">
        <div className="mx-auto flex max-w-3xl flex-col gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-baseline justify-between gap-4">
            <Wordmark />
            <span className="text-band-muted text-sm tabular-nums">
              {t("onboarding.step", { step, total: ONBOARDING_STEPS })}
            </span>
          </div>
          <Meter className="h-1.5" value={step} max={ONBOARDING_STEPS} tone="accent" />
        </div>
      </div>
      <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 pt-6 sm:px-6 sm:pt-8">
        <header className="mb-2 flex flex-col items-start gap-2">
          {back !== undefined && (
            <a className={TEXT_LINK} href={back.href}>
              {back.label}
            </a>
          )}
          <h1 className="title-page">{title}</h1>
          {hint !== undefined && <p className="max-w-prose text-muted">{hint}</p>}
        </header>
        {children}
      </main>
    </div>
  );
}

/** Slips on the rail, one of them in work. */
function Slips() {
  const slips = [
    { x: 24, height: 118, lines: [60, 44, 52] },
    { x: 124, height: 168, lines: [64, 50, 64, 38, 56], lit: true },
    { x: 224, height: 96, lines: [56, 40] },
  ];
  return (
    <svg viewBox="0 0 328 200" className="w-full max-w-sm" aria-hidden="true">
      {slips.map(({ x, height, lines, lit }) => (
        <g key={x}>
          <path
            className={lit ? "fill-band-ink" : "fill-band-line"}
            d={`M${x} 12v${height}l10 8 10-8 10 8 10-8 10 8 10-8 10 8 10-8v-${height}z`}
          />
          {lines.map((width, i) => (
            <rect
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed drawing
              key={i}
              className={lit ? (i === 0 ? "fill-band-accent" : "fill-band-muted") : "fill-band"}
              x={x + 8}
              y={32 + i * 20}
              width={width}
              height={i === 0 ? 9 : 5}
              rx="2"
            />
          ))}
        </g>
      ))}
      <rect className="fill-band-muted" x="0" y="4" width="328" height="14" rx="7" />
      <rect className="fill-band-ink" x="6" y="6" width="316" height="3" rx="1.5" />
    </svg>
  );
}

/** Pages outside the app, with one thing to do. */
export function EntryFrame({
  tagline = false,
  children,
}: {
  /** Only where somebody arrives, not where something ends. */
  tagline?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex min-h-dvh flex-col",
        tagline && "lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]",
      )}
    >
      <div
        className={cn(
          "flex flex-col justify-between gap-10 bg-band px-4 py-5 text-band-ink sm:px-8",
          tagline && "lg:p-12",
        )}
      >
        <Wordmark className={tagline ? "lg:text-3xl" : undefined} />
        {tagline && (
          <>
            <div className="hidden lg:block">
              <Slips />
            </div>
            <p lang="en" className="title-page max-w-[14ch] lg:text-5xl">
              {APP_TAGLINE}
            </p>
          </>
        )}
      </div>
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-4 px-4 py-8 sm:px-8">
        {children}
      </main>
    </div>
  );
}
