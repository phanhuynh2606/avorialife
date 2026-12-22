"use client";

import { useEffect } from "react";

// Gửi lỗi trình duyệt (cả lỗi 3D/WebGPU) lên Sentry (OPS-01). Tải SDK sau khi trang chạy để không nặng thêm lúc vào game.
export function ErrorReporting() {
  useEffect(() => {
    const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
    if (!dsn || process.env.NODE_ENV !== "production") return;
    void import("@sentry/browser")
      .then((Sentry) =>
        Sentry.init({
          dsn,
          release: process.env.NEXT_PUBLIC_SENTRY_RELEASE || undefined,
          environment: process.env.NODE_ENV,
          // Mặc định chỉ bắt lỗi (không tracing/replay): giữ hạn mức gói miễn phí
        }),
      )
      .catch(() => undefined);
  }, []);
  return null;
}
