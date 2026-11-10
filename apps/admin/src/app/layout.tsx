import type { Metadata } from "next";
import React from "react";

export const metadata: Metadata = {
  title: "Avoria Life — Admin Dashboard",
  description: "Internal operations & game management console",
};

export default function AdminRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          fontFamily: "system-ui, sans-serif",
          backgroundColor: "#f8f9fa",
        }}
      >
        <header
          style={{
            padding: "1rem 2rem",
            background: "#1e293b",
            color: "#fff",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <strong>🛡️ Avoria Life — Admin Console</strong>
          <span style={{ fontSize: "0.875rem", opacity: 0.8 }}>
            Internal / Protected
          </span>
        </header>
        <div style={{ padding: "2rem" }}>{children}</div>
      </body>
    </html>
  );
}
