"use client";

import React from "react";
import { STATUS_COLORS } from "../../constants";

export type BadgeVariant = keyof typeof STATUS_COLORS | "default";

interface StatusBadgeProps {
  variant?: BadgeVariant;
  label?: string;
  children?: React.ReactNode;
  dot?: boolean;
}

// Badge hiển thị trạng thái chuẩn UX màu sắc thống nhất
export function StatusBadge({ variant = "default", label, children, dot }: StatusBadgeProps) {
  const config = variant !== "default" && STATUS_COLORS[variant] ? STATUS_COLORS[variant] : null;

  const style: React.CSSProperties = {
    fontSize: "12px",
    fontWeight: 600,
    padding: "3px 10px",
    borderRadius: "999px",
    whiteSpace: "nowrap",
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    backgroundColor: config ? config.bg : "#EEF1EC",
    color: config ? config.fg : "#59615A",
  };

  return (
    <span style={style}>
      {dot && (
        <span
          style={{
            width: "6px",
            height: "6px",
            borderRadius: "50%",
            backgroundColor: config ? config.fg : "#59615A",
          }}
        />
      )}
      {children || label || (config ? config.label : "")}
    </span>
  );
}
