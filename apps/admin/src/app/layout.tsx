import type { Metadata } from "next";
import React from "react";
import "./globals.css";
import { AdminStoreProvider } from "../lib/admin-store";

export const metadata: Metadata = {
  title: "Avoria Life — Admin Dashboard",
  description: "Internal operations, gameplay configuration & audit console",
};

export default function AdminRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi">
      <body>
        <AdminStoreProvider>
          {children}
        </AdminStoreProvider>
      </body>
    </html>
  );
}
