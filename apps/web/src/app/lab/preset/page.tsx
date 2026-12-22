"use client";

// Lab thử nhân vật & động tác: ?p=male_01_aodai&clip=walk&view=x,y,z,tx,ty,tz
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import type { Outfit } from "@avoria/contracts";
import { CHARACTERS_CONFIG, starterOutfit } from "@avoria/game-config";

const Preview = dynamic(() => import("../../create/Preview"), { ssr: false });
const CLIPS = ["idle", "walk", "run", "digging", "watering", "driving", "waving", "jumping"] as const;
const PRESETS = Object.entries(CHARACTERS_CONFIG.presets);

export default function PresetLab() {
  const [p, setP] = useState<{ id: string; colors: { top: string; bottom: string; hair: string }; clip: string; outfit?: Outfit; coat?: boolean; helmet?: boolean } | null>(null);
  const [view, setView] = useState<number[] | undefined>();

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("view")) setView(q.get("view")!.split(",").map(Number));
    const c = (k: string, d: string) => "#" + (q.get(k) ?? d);
    const o = q.get("o");
    const body = o === "nam" || o === "nu" ? o : undefined;
    const id = q.get("p") ?? "male_01_aodai";
    setP({
      id,
      colors: { top: c("top", "e8e4da"), bottom: c("bottom", "3b4a63"), hair: c("hair", "2a201c") },
      clip: q.get("clip") ?? "idle",
      // ?o=nam|nu: người mặc đồ rời, &items=a,b,c để đổi món
      outfit: body && { ...starterOutfit(body), ...(q.get("items") && { items: q.get("items")!.split(",") }), colors: Object.fromEntries((q.get("dye") ?? "").split(",").filter(Boolean).map((d) => d.split(":"))) },
      coat: q.has("coat"),
      helmet: q.has("helmet"),
    });
    // #items=a,b đổi món tại chỗ, để chụp ảnh từng món không phải tải lại trang
    const onHash = () => {
      const items = new URLSearchParams(window.location.hash.slice(1)).get("items")?.split(",");
      if (items) setP((old) => old?.outfit ? { ...old, outfit: { ...old.outfit, items } } : old);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  if (!p) return null;
  if (view) return <Preview preset={p} view={view} height={700} />;

  return (
    <main style={{ maxWidth: 680, margin: "16px auto", padding: 16, display: "grid", gap: 12 }}>
      <h2 style={{ margin: 0 }}>Lab thử nhân vật (kéo chuột để xoay 360°)</h2>
      <Preview preset={p} orbit height={460} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {PRESETS.map(([code, def]) => (
          <button
            key={code}
            type="button"
            className={p.id === code ? "btn btn-primary" : "btn"}
            onClick={() => setP({ ...p, id: code, colors: def.defaultColors })}
          >
            {def.name} ({def.gender === "male" ? "Nam" : "Nữ"})
          </button>
        ))}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {CLIPS.map((clip) => (
          <button
            key={clip}
            type="button"
            className={p.clip === clip ? "btn btn-primary" : "btn"}
            onClick={() => setP({ ...p, clip })}
          >
            {clip}
          </button>
        ))}
      </div>
    </main>
  );
}
