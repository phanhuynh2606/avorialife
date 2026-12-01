import type { Metadata } from "next";
import { Be_Vietnam_Pro, JetBrains_Mono } from "next/font/google";
import React from "react";
import "./globals.css";
import { AdminStoreProvider } from "../lib/admin-store";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-sans",
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "Avoria Life — Admin Console",
  description: "Hệ thống vận hành nội bộ, cấu hình gameplay & kiểm toán Avoria Life",
};

// Gắn class dark trước khi hydrate để tránh nháy màu nền lúc tải trang
const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("avoria_admin_theme");var isDark=t!=="light";document.documentElement.classList.toggle("dark",isDark);document.documentElement.style.colorScheme=isDark?"dark":"light";}catch(e){document.documentElement.classList.add("dark");}})();`;

export default function AdminRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="vi"
      className={`${beVietnamPro.variable} ${jetBrainsMono.variable} dark`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      {/* Extension trình duyệt hay chèn thuộc tính vào body (vd. __processed_…), không phải lỗi của app */}
      <body
        suppressHydrationWarning
        className="min-h-dvh bg-background font-sans text-foreground antialiased selection:bg-primary/25 selection:text-foreground"
      >
        <AdminStoreProvider>{children}</AdminStoreProvider>
      </body>
    </html>
  );
}
