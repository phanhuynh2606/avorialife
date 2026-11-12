"use client";

import React from "react";

export interface TabItem<T extends string = string> {
  id: T;
  label: string;
  count?: number;
  badge?: string;
}

interface TabsProps<T extends string = string> {
  items: TabItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
  variant?: "pill" | "underline";
}

// Thanh chuyển đổi Tab tái sử dụng (hỗ trợ dạng pill và underline)
export function Tabs<T extends string = string>({
  items,
  activeId,
  onChange,
  variant = "pill",
}: TabsProps<T>) {
  if (variant === "underline") {
    return (
      <div style={{ display: "flex", gap: "4px", borderBottom: "1px solid #E3E6E1", overflowX: "auto" }}>
        {items.map((tab) => {
          const isActive = tab.id === activeId;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChange(tab.id)}
              style={{
                padding: "12px 16px",
                border: "none",
                background: "none",
                fontSize: "14px",
                fontWeight: isActive ? 600 : 500,
                color: isActive ? "#1E6B47" : "#59615A",
                borderBottom: isActive ? "2px solid #1E6B47" : "2px solid transparent",
                cursor: "pointer",
                whiteSpace: "nowrap",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span
                  style={{
                    fontSize: "11px",
                    padding: "1px 6px",
                    borderRadius: "999px",
                    backgroundColor: isActive ? "#E5F1EA" : "#EEF1EC",
                    color: isActive ? "#14502F" : "#59615A",
                  }}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        backgroundColor: "#EEF1EC",
        borderRadius: "8px",
        padding: "4px",
        gap: "4px",
        overflowX: "auto",
      }}
    >
      {items.map((tab) => {
        const isActive = tab.id === activeId;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            style={{
              height: "34px",
              padding: "0 14px",
              borderRadius: "6px",
              border: "none",
              backgroundColor: isActive ? "#FFFFFF" : "transparent",
              fontWeight: isActive ? 600 : 400,
              fontSize: "13px",
              color: isActive ? "#161A17" : "#59615A",
              boxShadow: isActive ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
              cursor: "pointer",
              whiteSpace: "nowrap",
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
            }}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span
                style={{
                  fontSize: "11px",
                  padding: "1px 6px",
                  borderRadius: "999px",
                  backgroundColor: isActive ? "#E5F1EA" : "transparent",
                  color: isActive ? "#14502F" : "#59615A",
                }}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
