"use client";

import { useEffect, useRef } from "react";

/** Clip ngắn quay trong game, chỉ tải và chạy khi cuộn tới. Máy bật giảm chuyển động hoặc tiết kiệm dữ liệu thì giữ ảnh. */
export function LiveShot({ name, alt }: { name: string; alt: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current!;
    const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
    if (connection?.saveData || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const watcher = new IntersectionObserver(
      ([entry]) => {
        // Trình duyệt chặn tự chạy (chế độ tiết kiệm pin) thì ảnh bìa vẫn còn đó.
        if (entry!.isIntersecting) void video.play().catch(() => undefined);
        else video.pause();
      },
      { threshold: 0.35 },
    );
    watcher.observe(video);
    return () => watcher.disconnect();
  }, []);
  const src = `/images/landing/clip-${name}`;
  return <video ref={ref} src={`${src}.mp4`} poster={`${src}.webp`} aria-label={alt} muted loop playsInline preload="none" />;
}
