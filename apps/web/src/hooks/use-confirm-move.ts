"use client";

import { useEffect, useState } from "react";

const KEY = "avoria.minigame.confirmMove";

/**
 * Chạm 2 lần mới đi nước (chống bấm nhầm ô nhỏ trên mobile). Mặc định bật trên màn cảm ứng,
 * lựa chọn lưu localStorage theo máy. `tap(target, fire)`: lần đầu chỉ đánh dấu ô, chạm lại đúng ô đó mới gửi.
 */
export function useConfirmMove() {
  const [on, setOn] = useState(false);
  const [pending, setPending] = useState<number | null>(null);
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {}
    setOn(saved === null ? window.matchMedia("(pointer: coarse)").matches : saved === "1");
  }, []);
  const toggle = () => {
    setOn(!on);
    setPending(null);
    try {
      localStorage.setItem(KEY, on ? "0" : "1");
    } catch {}
  };
  const tap = (target: number, fire: () => void) => {
    if (on && pending !== target) return setPending(target);
    setPending(null);
    fire();
  };
  return { on, toggle, pending, tap, clear: () => setPending(null) };
}
