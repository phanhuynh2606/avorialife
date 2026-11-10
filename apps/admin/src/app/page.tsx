"use client";

import React from "react";

export default function AdminDashboardPage() {
  return (
    <main>
      <h1>Admin Dashboard Baseline</h1>
      <p>Internal Operations & Game Config Console (Scaffold)</p>
      <div
        style={{
          marginTop: "1.5rem",
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
          gap: "1rem",
        }}
      >
        <div
          style={{
            padding: "1rem",
            background: "#fff",
            borderRadius: "8px",
            border: "1px solid #e2e8f0",
          }}
        >
          <h3>API Client Connection</h3>
          <p style={{ color: "#64748b", fontSize: "0.9rem" }}>
            Communicates via protected Admin API endpoints only. No direct
            database access.
          </p>
        </div>
        <div
          style={{
            padding: "1rem",
            background: "#fff",
            borderRadius: "8px",
            border: "1px solid #e2e8f0",
          }}
        >
          <h3>Security & RBAC</h3>
          <p style={{ color: "#64748b", fontSize: "0.9rem" }}>
            Server-enforced RBAC and structured audit logging.
          </p>
        </div>
      </div>
    </main>
  );
}
