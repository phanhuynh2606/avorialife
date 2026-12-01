"use client";

import React from "react";
import { STATUS_COLORS } from "../../constants";
import { cn } from "../../lib/utils";

export type BadgeVariant = keyof typeof STATUS_COLORS | "default";

interface StatusBadgeProps {
  variant?: BadgeVariant;
  label?: string;
  children?: React.ReactNode;
  dot?: boolean;
  className?: string;
}

const VARIANT_CLASSES: Record<BadgeVariant, { pill: string; dot: string }> = {
  active: {
    pill: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/25",
    dot: "bg-emerald-500",
  },
  resolved: {
    pill: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/25",
    dot: "bg-emerald-500",
  },
  muted: {
    pill: "bg-amber-500/12 text-amber-700 dark:text-amber-400 border-amber-500/25",
    dot: "bg-amber-500",
  },
  investigating: {
    pill: "bg-amber-500/12 text-amber-700 dark:text-amber-400 border-amber-500/25",
    dot: "bg-amber-500",
  },
  banned: {
    pill: "bg-rose-500/12 text-rose-700 dark:text-rose-400 border-rose-500/25",
    dot: "bg-rose-500",
  },
  new: {
    pill: "bg-rose-500/12 text-rose-700 dark:text-rose-400 border-rose-500/25",
    dot: "bg-rose-500",
  },
  default: {
    pill: "bg-muted text-muted-foreground border-border",
    dot: "bg-muted-foreground",
  },
};

// Badge hiển thị trạng thái chuẩn semantic tokens (Dark & Light)
export function StatusBadge({
  variant = "default",
  label,
  children,
  dot = true,
  className,
}: StatusBadgeProps) {
  const config =
    variant !== "default" && STATUS_COLORS[variant]
      ? STATUS_COLORS[variant]
      : null;
  const tone = VARIANT_CLASSES[variant] ?? VARIANT_CLASSES.default;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold leading-5",
        tone.pill,
        className,
      )}
    >
      {dot && <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", tone.dot)} />}
      {children || label || (config ? config.label : "")}
    </span>
  );
}
