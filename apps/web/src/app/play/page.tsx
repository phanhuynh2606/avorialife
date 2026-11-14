"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
// Nhập riêng bridge để three.js không lọt vào bundle tải đầu (GameCanvas tải sau qua dynamic)
import { createGameBridge } from "@avoria/game-client/bridge";
import { Hud, type Profile } from "../../components/Hud";
import { InventoryPanel } from "../../components/InventoryPanel";
import { NpcShopPanel } from "../../components/NpcShopPanel";
import { api, ApiError, logout, refreshSession } from "../../lib/api";
import type { Appearance, Outfit } from "@avoria/contracts";

// WebGL/WebGPU chỉ chạy trên trình duyệt
const GameCanvas = dynamic(
  () => import("@avoria/game-client").then((m) => m.GameCanvas),
  { ssr: false },
);

type Me = {
  player: Omit<Profile, "gold">;
  wallet: { gold: string } | null;
  character: { appearanceSetAt: string | null; appearance: Appearance | null; outfit: Outfit } | null;
  home: { houseLevel: number } | null;
};

export default function PlayPage() {
  const router = useRouter();
  const bridge = useMemo(createGameBridge, []);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inventory, setInventory] = useState(false);
  const [npc, setNpc] = useState<"sau" | "tin" | null>(null);
  const [guest, setGuest] = useState(false);
  // Ngoại hình + trang phục thật cho nhân vật trong cảnh; chỉ cập nhật khi đổi để không dựng lại nhân vật mỗi phút
  const [look, setLook] = useState<{ appearance: Appearance; outfit: Outfit } | null>(null);
  const [houseLevel, setHouseLevel] = useState<1 | 2 | 3>(1);

  const load = useCallback(async () => {
    try {
      const me = await api<Me>("v1/characters/me");
      if (!me.character?.appearanceSetAt) return router.replace("/create");
      const next = { appearance: me.character.appearance!, outfit: me.character.outfit };
      setLook((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      setHouseLevel(Math.min(3, Math.max(1, me.home?.houseLevel ?? 1)) as 1 | 2 | 3);
      setProfile({ ...me.player, gold: me.wallet?.gold ?? "0" });
      setError(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401)
        return router.replace("/login");
      setError(e instanceof ApiError ? e.message : "Không tải được nhân vật");
    }
  }, [router]);

  // Mở trang (hoặc F5) thì access token trong bộ nhớ đã mất: lấy lại bằng cookie refresh.
  // shortcut: chưa có phiên thì vào xem cảnh 3D dạng khách (không HUD), bỏ khi mở chơi thật — trả lại router.replace("/login").
  useEffect(() => {
    refreshSession().then((ok) => (ok ? load() : setGuest(true)));
  }, [load]);

  // Thể lực hồi theo thời gian: cập nhật mỗi phút và khi quay lại tab
  useEffect(() => {
    if (guest) return;
    const id = setInterval(load, 60_000);
    window.addEventListener("focus", load);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", load);
    };
  }, [load, guest]);

  const closeInventory = useCallback(() => setInventory(false), []);
  const closeNpc = useCallback(() => setNpc(null), []);

  useEffect(() => bridge.onEvent((event) => {
    if (event.type === "openNpc") {
      setInventory(false);
      // đang giao dịch với 1 NPC thì bỏ qua lệnh mở NPC khác (tránh mất form đang nhập)
      setNpc((prev) => prev ?? event.npc);
    }
  }), [bridge]);

  return (
    <main
      style={{
        position: "fixed",
        inset: 0,
        overflow: "hidden",
        touchAction: "none",
      }}
    >
      <GameCanvas bridge={bridge} appearance={look?.appearance} outfit={look?.outfit} houseLevel={houseLevel} />
      {profile && (
        <Hud
          profile={profile}
          bridge={bridge}
          inventoryOpen={inventory}
          onInventory={() => { setNpc(null); setInventory(true); }}
          onLogout={async () => {
            await logout();
            router.replace("/login");
          }}
        />
      )}
      {inventory && <InventoryPanel onClose={closeInventory} />}
      {/* Đưa Sheet ra ngoài canvas để touch-action của cảnh không chặn cuộn trên mobile. */}
      {npc && createPortal(
        <NpcShopPanel key={npc} npc={npc} gold={profile?.gold ?? null} onClose={closeNpc} onChanged={load} />,
        document.body,
      )}
      {!profile && !guest && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "grid",
            placeItems: "center",
            pointerEvents: "none",
          }}
        >
          <div
            className="panel"
            style={{ padding: "12px 18px", pointerEvents: "auto" }}
          >
            {error ? (
              <>
                <div className="alert" style={{ marginBottom: 8 }}>
                  {error}
                </div>
                <button className="btn" onClick={load}>
                  Thử lại
                </button>
              </>
            ) : (
              "Đang vào vườn…"
            )}
          </div>
        </div>
      )}
    </main>
  );
}
