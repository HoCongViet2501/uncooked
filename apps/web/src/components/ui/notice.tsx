import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

const TONES = {
  danger: "bg-danger-soft text-danger",
  warn: "bg-warn-soft text-warn",
  ok: "bg-ok-soft text-ok",
  plain: "bg-surface text-ink",
};

export function Notice({
  tone = "plain",
  className,
  ...props
}: ComponentProps<"div"> & { tone?: keyof typeof TONES }) {
  return (
    <div
      className={cn("break-words rounded-md px-4 py-3 text-sm", TONES[tone], className)}
      {...props}
    />
  );
}

/** Something went wrong; read out at once. */
export function Alert(props: ComponentProps<"div">) {
  return <Notice role="alert" tone="danger" {...props} />;
}
