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
      {/* Extension trình duyệt hay chèn thuộc tính vào body (vd. __processed_…), không phải lỗi của app */}
      <body suppressHydrationWarning>
        <AdminStoreProvider>
          {children}
        </AdminStoreProvider>
      </body>
    </html>
  );
}
