"use client";

// Pháo giấy thắng ván vẽ trên 1 canvas (nhẹ hơn hàng chục node DOM); tự dừng sau ~2.4s
import { useEffect, useRef } from "react";

const COLORS = ["#e5484d", "#f5b400", "#30a46c", "#3e63dd", "#8e4ec6", "#ff8b3e"];

export function WinBurst() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = cv.getContext("2d")!;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = innerWidth * dpr;
    cv.height = innerHeight * dpr;
    ctx.scale(dpr, dpr);
    // Điện thoại ít mảnh hơn để giữ FPS
    const n = innerWidth < 600 ? 45 : 80;
    const bits = Array.from({ length: n }, (_, k) => ({
      x: innerWidth / 2 + (Math.random() - 0.5) * 120,
      y: innerHeight * 0.35,
      vx: (Math.random() - 0.5) * 9,
      vy: -6 - Math.random() * 7,
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.3,
      c: COLORS[k % COLORS.length]!,
      w: 6 + Math.random() * 5,
    }));
    const t0 = performance.now();
    let raf = 0;
    const draw = (t: number) => {
      const age = (t - t0) / 2400;
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      if (age >= 1) return;
      ctx.globalAlpha = 1 - age * age;
      for (const b of bits) {
        b.vy += 0.25;
        b.vx *= 0.99;
        b.x += b.vx;
        b.y += b.vy;
        b.r += b.vr;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.r);
        ctx.fillStyle = b.c;
        ctx.fillRect(-b.w / 2, -b.w * 0.35, b.w, b.w * 0.7);
        ctx.restore();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={ref} className="mg-confetti" aria-hidden />;
}
