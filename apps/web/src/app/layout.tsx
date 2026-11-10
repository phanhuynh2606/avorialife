import type { Metadata } from "next";
import React from "react";

export const metadata: Metadata = {
  title: "Avoria Life",
  description: "A browser-based social life simulation game",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif" }}>
        {children}
      </body>
    </html>
  );
}
