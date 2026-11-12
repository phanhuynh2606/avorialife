"use client";

import React from "react";

interface StatCardProps {
  title: string;
  value: string | number;
  subtext?: string;
  trend?: {
    text: string;
    positive?: boolean;
  };
  icon?: React.ReactNode;
}

// Thẻ hiển thị số liệu thống kê / KPI
export function StatCard({ title, value, subtext, trend, icon }: StatCardProps) {
  return (
    <div
      style={{
        backgroundColor: "#FFFFFF",
        border: "1px solid #E3E6E1",
        borderRadius: "12px",
        padding: "20px",
        display: "flex",
        flexDirection: "column",
        gap: "6px",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: "13px", color: "#59615A", fontWeight: 500 }}>{title}</span>
        {icon && <div style={{ color: "#1E6B47" }}>{icon}</div>}
      </div>

      <div style={{ fontSize: "28px", fontWeight: 700, color: "#161A17", letterSpacing: "-0.02em" }}>
        {value}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", marginTop: "2px" }}>
        {trend && (
          <span style={{ fontWeight: 600, color: trend.positive ? "#14502F" : "#B42318" }}>
            {trend.text}
          </span>
        )}
        {subtext && <span style={{ color: "#59615A" }}>{subtext}</span>}
      </div>
    </div>
  );
}
