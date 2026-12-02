"use client";

import { useEffect } from "react";

export function StaticAssetsWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !window.isSecureContext ||
        !("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
  }, []);
  return null;
}
