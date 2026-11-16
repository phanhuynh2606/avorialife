import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import React from "react";
import "./globals.css";

// Font có đủ dấu tiếng Việt, tải sẵn khi build (không gọi Google lúc chạy)
const font = Be_Vietnam_Pro({
  subsets: ["vietnamese", "latin"],
  weight: ["400", "600", "700"],
});

export const metadata: Metadata = {
  title: "Avoria Life",
  icons: { icon: "/brand/logo.webp", apple: "/brand/logo.webp" },
  description:
    "Trồng trọt, chăn nuôi và sống cùng hàng xóm trong một xóm vườn 3D ngay trên trình duyệt",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi">
      {/* tiện ích trình duyệt (dịch, chặn quảng cáo…) hay gắn thuộc tính lạ vào body trước khi React chạy: bỏ qua lệch thuộc tính ở đúng thẻ này */}
      <body className={font.className} suppressHydrationWarning>{children}</body>
    </html>
  );
}
