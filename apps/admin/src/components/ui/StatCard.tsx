"use client";

import React from "react";
import { cn } from "../../lib/utils";

interface StatCardProps {
  title: string;
  value: string | number;
  subtext?: string;
  trend?: {
    text: string;
    positive?: boolean;
  };
  icon?: React.ReactNode;
  tone?: "default" | "danger" | "warning" | "success";
  footer?: React.ReactNode;
}

// Thẻ hiển thị số liệu KPI thống nhất cho cả Dark & Light mode
export function StatCard({
  title,
  value,
  subtext,
  trend,
  icon,
  tone = "default",
  footer,
}: StatCardProps) {
  return (
    <div className="group rounded-xl border border-border bg-card p-5 shadow-card transition-colors hover:border-primary/35 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground tracking-wide">
          {title}
        </span>
        {icon && (
          <div
            className={cn(
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors",
              tone === "danger"
                ? "border-rose-500/25 bg-rose-500/10 text-rose-500"
                : tone === "warning"
                  ? "border-amber-500/25 bg-amber-500/10 text-amber-500"
                  : "border-primary/20 bg-primary/10 text-primary",
            )}
          >
            {icon}
          </div>
        )}
      </div>

      <div
        className={cn(
          "text-3xl font-bold tracking-tight tabular-nums leading-none",
          tone === "danger"
            ? "text-rose-500"
            : tone === "warning"
              ? "text-amber-500"
              : tone === "success"
                ? "text-emerald-500"
                : "text-foreground",
        )}
      >
        {value}
      </div>

      {(trend || subtext || footer) && (
        <div className="flex flex-wrap items-center gap-2 text-xs pt-0.5">
          {trend && (
            <span
              className={cn(
                "inline-flex items-center rounded-md px-1.5 py-0.5 font-semibold tabular-nums",
                trend.positive
                  ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                  : "bg-rose-500/12 text-rose-600 dark:text-rose-400",
              )}
            >
              {trend.text}
            </span>
          )}
          {subtext && <span className="text-muted-foreground">{subtext}</span>}
          {footer}
        </div>
      )}
    </div>
  );
}
