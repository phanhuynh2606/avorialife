"use client";

import { useEffect } from "react";

// Esc đóng lớp trên cùng; dùng chung cho Sheet và Alert
export function useEscape(onClose: () => void, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose, enabled]);
}
