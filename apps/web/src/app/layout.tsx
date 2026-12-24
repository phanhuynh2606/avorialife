import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import React from "react";
import { StaticAssetsWorker } from "../components/StaticAssetsWorker";
import { ErrorReporting } from "../components/ErrorReporting";
import "./globals.css";
import "./hud-responsive.css";
import "./game-dialogs.css";
import "./game-select.css";

// Font có đủ dấu tiếng Việt, tải sẵn khi build (không gọi Google lúc chạy)
const font = Be_Vietnam_Pro({
  subsets: ["vietnamese", "latin"],
  weight: ["400", "600", "700"],
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL
  ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined);

export const metadata: Metadata = {
  ...(siteUrl ? { metadataBase: new URL(siteUrl) } : {}),
  title: { default: "Xóm Vườn", template: "%s | Xóm Vườn" },
  icons: { icon: "/brand/xomvuon-icon.webp", apple: "/brand/xomvuon-icon.png" },
  description:
    "Trồng trọt, chăn nuôi và sống cùng hàng xóm trong một xóm vườn 3D ngay trên trình duyệt",
  // "./" lấy theo đường dẫn từng trang, nên mỗi trang tự trỏ về đúng địa chỉ của mình.
  alternates: { canonical: "./" },
  openGraph: {
    type: "website",
    locale: "vi_VN",
    siteName: "Xóm Vườn",
    images: [{ url: "/brand/xomvuon-chia-se.jpg", width: 1200, height: 630, alt: "Xóm Vườn, game nông trại và dạo phố Hà Nội" }],
  },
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
      <body className={font.className} suppressHydrationWarning>
        {children}
        <StaticAssetsWorker />
        <ErrorReporting />
      </body>
    </html>
  );
}
