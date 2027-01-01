import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

export function Label({ className, ...props }: ComponentProps<"label">) {
  // biome-ignore lint/a11y/noLabelWithoutControl: callers pass htmlFor or wrap the control.
  return <label className={cn("font-semibold text-sm", className)} {...props} />;
}

/** A checkbox or radio with its text: the whole row can be pressed and shows that it is chosen. */
export function Choice({ className, ...props }: ComponentProps<"label">) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: callers wrap the control.
    <label
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-md border border-line px-3 py-2.5 text-sm hover:bg-hover has-checked:border-accent has-checked:bg-accent-soft has-disabled:cursor-default has-disabled:opacity-60 [&>input]:mt-0.5",
        className,
      )}
      {...props}
    />
  );
}
