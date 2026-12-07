"use client";

import React, { useEffect, useRef, useState } from "react";
import { FISHING_CONFIG as F } from "@avoria/game-config";
import { api, idempotentApi, ApiError } from "../lib/api";
import { playSound } from "@avoria/game-client/audio";

type Phase = "idle" | "waiting" | "bite" | "busy";
interface CastRes { castId: string; biteInMs: number; reelWindowMs: number; bait: number }
interface ReelRes { result: "catch" | "junk" | "early" | "late"; fish?: { name: string; weightKg: number; rare: boolean }; xpGained?: number }

/** Câu cá ở Khu Câu Cá (PD-12): quăng → chờ phao giật → bấm Kéo trong cửa sổ ngắn. */
export function FishingPanel({ onToast, onChanged }: { onToast: (s: string) => void; onChanged: () => Promise<void> }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [bait, setBait] = useState<number | null>(null);
  const cast = useRef<CastRes | null>(null);
  const timers = useRef<number[]>([]);
  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => clear, []);

  const err = (e: unknown, fallback: string) => onToast(e instanceof ApiError ? e.message : fallback);

  const buyBait = async () => {
    setPhase("busy");
    try {
      const r = await idempotentApi<{ bait: number }>("v1/city/fishing/bait", { method: "POST", });
      setBait(r.bait);
      await onChanged();
    } catch (e) { err(e, "Chưa mua được mồi"); }
    setPhase("idle");
  };

  const doCast = async () => {
    setPhase("busy");
    try {
      const r = await api<CastRes>("v1/city/fishing/cast", { method: "POST" });
      cast.current = r;
      playSound("fish_cast");
      setBait(r.bait);
      setPhase("waiting");
      timers.current.push(window.setTimeout(() => { setPhase("bite"); playSound("fish_bite"); }, r.biteInMs));
      // hết cửa sổ mà chưa kéo thì cá sổng
      timers.current.push(window.setTimeout(() => { setPhase("idle"); onToast("Cá sổng mất rồi…"); }, r.biteInMs + r.reelWindowMs));
    } catch (e) { err(e, "Chưa quăng câu được"); setPhase("idle"); }
  };

  // Kéo lúc chưa cắn cũng gửi lên: server xử thua (sớm) để không lộ giờ cắn qua client
  const reel = async () => {
    if (!cast.current) return;
    clear();
    playSound("fish_reel");
    setPhase("busy");
    try {
      const r = await api<ReelRes>("v1/city/fishing/reel", { method: "POST", body: JSON.stringify({ castId: cast.current.castId }) });
      onToast(
        r.result === "catch" ? `Câu được ${r.fish!.rare ? "Cá hiếm! " : ""}${r.fish!.name} ${r.fish!.weightKg} kg (+${r.xpGained} XP)`
        : r.result === "junk" ? "Vớt được chiếc dép cũ…"
        : r.result === "early" ? "Kéo sớm quá, cá chạy mất!"
        : "Chậm tay rồi, cá sổng mất…",
      );
      if (r.result === "catch") { playSound("fish_catch"); await onChanged(); }
    } catch (e) { err(e, "Chưa kéo được"); }
    cast.current = null;
    setPhase("idle");
  };

  return (
    <div className="gpn-qlist">
      <p>Mua mồi ngay trong bảng này. Bạn có thể đứng câu trên sàn dù các ghế đã có người.</p>
      <p>Mỗi lần quăng tốn {F.energyCost} Thể lực + 1 mồi. Cá thường mở từ cấp {F.unlockLevel}, cá hiếm xuất hiện theo giờ từ cấp {F.rareUnlockLevel}.{bait != null && ` Mồi còn: ${bait}.`}</p>
      {phase === "waiting" || phase === "bite" ? (
        <button type="button" className={`btn ${phase === "bite" ? "btn-primary" : ""}`} onClick={() => void reel()}>
          {phase === "bite" ? "Phao giật! KÉO!" : "…chờ cá cắn (bấm để kéo)"}
        </button>
      ) : (
        <>
          <button type="button" className={bait === 0 ? "btn" : "btn btn-primary"} disabled={phase === "busy" || bait === 0} onClick={() => void doCast()}>Quăng câu</button>
          <button type="button" className={bait === 0 ? "btn btn-primary" : "btn"} disabled={phase === "busy"} onClick={() => void buyBait()}>
            Mua mồi ({F.bait.packSize} {F.bait.name}, {F.bait.packPriceXu} Xu)
          </button>
        </>
      )}
    </div>
  );
}
