import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

// 16px: a phone zooms in on anything smaller.
const FIELD = "w-full rounded-md border border-line-strong bg-surface text-base text-ink";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(FIELD, "flex h-11 px-3", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(FIELD, "min-h-24 p-3", className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn(FIELD, "h-11 px-2", className)} {...props} />;
}
