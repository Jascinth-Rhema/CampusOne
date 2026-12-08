import * as React from "react";
import { cn } from "@/lib/utils";

export function Badge({
  className,
  variant = "default",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & {
  variant?:
    | "default"
    | "gold"
    | "maroon"
    | "green"
    | "red"
    | "amber"
    | "blue"
    | "outline"
    | "secondary";
}) {
  const styles: Record<string, string> = {
    default:
      "bg-[var(--accent)] text-[#1F1A1D] border-[var(--accent-hover)]",
    gold:
      "bg-[var(--accent)] text-[#1F1A1D] border-[var(--accent-hover)]",
    maroon:
      "bg-[var(--primary-soft)] text-[var(--primary)] border-[var(--primary)]/25",
    green:
      "bg-[var(--success-soft)] text-[var(--success)] border-[var(--success)]/25",
    red:
      "bg-[var(--danger-soft)] text-[var(--danger)] border-[var(--danger)]/25",
    amber:
      "bg-[var(--warning-soft)] text-[var(--warning)] border-[var(--warning)]/25",
    blue:
      "bg-[var(--info-soft)] text-[var(--info)] border-[var(--info)]/25",
    secondary: "bg-secondary text-secondary-foreground border-border",
    outline: "bg-transparent text-foreground border-border",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        styles[variant],
        className
      )}
      {...props}
    />
  );
}
