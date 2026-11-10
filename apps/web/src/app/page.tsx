"use client";

import React, { useEffect, useState } from "react";
import { AvoriaGameMount } from "@avoria/game-client";

export default function HomePage() {
  const [mountStatus, setMountStatus] = useState<string>("initializing");

  useEffect(() => {
    const game = new AvoriaGameMount({
      canvasElementId: "game-canvas",
      apiUrl: process.env["NEXT_PUBLIC_API_URL"] || "http://localhost:4000",
      realtimeUrl:
        process.env["NEXT_PUBLIC_REALTIME_URL"] || "http://localhost:4001",
    });
    const result = game.initialize();
    setMountStatus(result.status);
  }, []);

  return (
    <main style={{ padding: "2rem", textAlign: "center" }}>
      <h1>🌿 Avoria Life</h1>
      <p>Web Shell & Game Client Mount Baseline</p>
      <div
        style={{
          marginTop: "1.5rem",
          padding: "1rem",
          border: "1px solid #ccc",
          borderRadius: "8px",
        }}
      >
        <strong>Game Mount Status:</strong> {mountStatus}
        <div
          id="game-canvas"
          style={{
            marginTop: "1rem",
            width: "100%",
            height: "400px",
            background: "#111",
            borderRadius: "4px",
          }}
        />
      </div>
    </main>
  );
}
