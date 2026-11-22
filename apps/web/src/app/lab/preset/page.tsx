"use client";

// Chụp kiểm nhân vật mẫu: ?top=hex&bottom=hex&hair=hex&clip=walk (không cần đăng nhập như /create)
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { DEFAULT_APPEARANCE, DEFAULT_OUTFIT } from "@avoria/game-config";

const Preview = dynamic(() => import("../../create/Preview"), { ssr: false });

export default function PresetLab() {
  const [p, setP] = useState<{ id: string; colors: { top: string; bottom: string; hair: string }; clip: string } | null>(null);
  const [view, setView] = useState<number[] | undefined>();
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("view")) setView(q.get("view")!.split(",").map(Number));
    const c = (k: string, d: string) => "#" + (q.get(k) ?? d);
    setP({ id: q.get("p") ?? "male_01", colors: { top: c("top", "e8e4da"), bottom: c("bottom", "3b4a63"), hair: c("hair", "2a201c") }, clip: q.get("clip") ?? "idle" });
  }, []);
  return p && <Preview appearance={DEFAULT_APPEARANCE} outfit={DEFAULT_OUTFIT} preset={p} forceWebGL view={view} height={view ? 700 : 300} />;
}
