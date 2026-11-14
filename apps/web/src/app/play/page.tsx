"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
// Nhập riêng bridge để three.js không lọt vào bundle tải đầu (GameCanvas tải sau qua dynamic)
import { createGameBridge, type FarmPlotView } from "@avoria/game-client/bridge";
import { calculatePlotUnlockCost } from "@avoria/game-config";
import { PlotPanel, TreePanel, type FarmItem, type TreeView } from "../../components/PlotPanel";
import { Sheet } from "../../components/ui";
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
  const [farm, setFarm] = useState<{ plots: FarmPlotView[]; trees: TreeView[]; items: FarmItem[]; offset: number } | null>(null);
  const [selectedPlot, setSelectedPlot] = useState<number | null>(null);
  const [plotAt, setPlotAt] = useState<[number, number]>([0, 0]);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(id);
  }, [toast]);
  const [selectedTree, setSelectedTree] = useState<string | null>(null);
  const [buyPlot, setBuyPlot] = useState<number | null>(null);
  const [buyError, setBuyError] = useState<string | null>(null);
  const [buyBusy, setBuyBusy] = useState(false);
  const buyBusyRef = useRef(false);
  const farmRef = useRef<typeof farm>(null);

  const sendFarm = useCallback((value: NonNullable<typeof farm>) => {
    bridge.send({ type: "setFarm", plots: value.plots, unlocked: value.plots.length, trees: value.trees, serverNow: new Date(Date.now() + value.offset).toISOString() });
  }, [bridge]);

  // vẽ trước kết quả thao tác lên ô (chờ server ~1 giây mới thấy là chậm); lần tải lại sau sẽ ghi đè bằng dữ liệu thật
  const patchPlot = useCallback((plotIndex: number, patch: Partial<FarmPlotView>) => {
    const cur = farmRef.current;
    if (!cur) return;
    const next = { ...cur, plots: cur.plots.map((p) => (p.plotIndex === plotIndex ? { ...p, ...patch } : p)) };
    farmRef.current = next;
    setFarm(next);
    sendFarm(next);
  }, [sendFarm]);

  const refreshFarm = useCallback(async () => {
    let serverDate: string | null = null;
    const [plots, trees, inventoryData] = await Promise.all([
      api<{ plots: FarmPlotView[] }>("v1/farming/plots", undefined, (date) => { serverDate = date; }),
      api<{ trees: TreeView[] }>("v1/trees"),
      api<{ bag: { items: FarmItem[] } }>("v1/inventory"),
    ]);
    const parsed = serverDate ? Date.parse(serverDate) : NaN;
    const value = { plots: plots.plots, trees: trees.trees, items: inventoryData.bag.items, offset: Number.isFinite(parsed) ? parsed - Date.now() : 0 };
    farmRef.current = value;
    setFarm(value);
    sendFarm(value);
  }, [sendFarm]);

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
  const refreshAll = useCallback(async () => { await Promise.all([refreshFarm(), load()]); }, [refreshFarm, load]);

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

  useEffect(() => {
    if (!profile || guest) return;
    const refresh = () => { refreshFarm().catch((e) => setError(e instanceof ApiError ? e.message : "Không tải được nông trại.")); };
    refresh();
    const id = setInterval(refresh, 30_000);
    return () => clearInterval(id);
  }, [Boolean(profile), guest, refreshFarm]);

  async function expandPlot() {
    if (buyPlot === null || buyBusyRef.current) return;
    buyBusyRef.current = true; setBuyBusy(true); setBuyError(null);
    try {
      await api("v1/farming/expand", { method: "POST", body: JSON.stringify({ plotIndex: buyPlot }) });
      try { await refreshAll(); setBuyPlot(null); } catch { setBuyError("Đã khai hoang nhưng chưa tải lại được dữ liệu."); }
    } catch (e) { setBuyError(e instanceof ApiError ? e.message : "Không khai hoang được ô đất."); }
    finally { buyBusyRef.current = false; setBuyBusy(false); }
  }

  const closeInventory = useCallback(() => setInventory(false), []);
  const closeNpc = useCallback(() => setNpc(null), []);

  useEffect(() => bridge.onEvent((event) => {
    if (event.type === "ready" && farmRef.current) sendFarm(farmRef.current);
    if (!profile) return;
    if (event.type === "openPlot") { setNpc(null); setInventory(false); setSelectedTree(null); setBuyPlot(null); setPlotAt(event.at); setSelectedPlot(event.plotIndex); }
    if (event.type === "openTree") { setNpc(null); setInventory(false); setSelectedPlot(null); setBuyPlot(null); setSelectedTree(event.code); }
    if (event.type === "buyPlot") { setNpc(null); setInventory(false); setSelectedPlot(null); setSelectedTree(null); setBuyError(null); setBuyPlot(event.plotIndex); }
    if (event.type === "openNpc") {
      setSelectedPlot(null); setSelectedTree(null); setBuyPlot(null);
      setInventory(false);
      // đang giao dịch với 1 NPC thì bỏ qua lệnh mở NPC khác (tránh mất form đang nhập)
      setNpc((prev) => prev ?? event.npc);
    }
  }), [bridge, profile, sendFarm]);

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
          onInventory={() => { setNpc(null); setSelectedPlot(null); setSelectedTree(null); setBuyPlot(null); setInventory(true); }}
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
      {farm && selectedPlot !== null && farm.plots.find((p) => p.plotIndex === selectedPlot) && createPortal(
        <PlotPanel key={selectedPlot} at={plotAt} plot={farm.plots.find((p) => p.plotIndex === selectedPlot)!} items={farm.items} offset={farm.offset} onClose={() => setSelectedPlot(null)} onChanged={refreshAll} onPatch={(patch) => patchPlot(selectedPlot, patch)} onError={setToast} />, document.body,
      )}
      {farm && selectedTree && farm.trees.find((t) => t.code === selectedTree) && createPortal(
        <TreePanel key={selectedTree} tree={farm.trees.find((t) => t.code === selectedTree)!} offset={farm.offset} onClose={() => setSelectedTree(null)} onChanged={refreshAll} onError={setToast} />, document.body,
      )}
      {buyPlot !== null && createPortal(
        <Sheet title="Khai hoang ô đất" onClose={() => setBuyPlot(null)}>
          <p>Chi phí: {calculatePlotUnlockCost(buyPlot).goldCost.toLocaleString("vi-VN")} Xu và {calculatePlotUnlockCost(buyPlot).energyCost} thể lực.</p>
          {buyError && <p className="alert" role="alert">{buyError}</p>}
          <button className="btn btn-primary" disabled={buyBusy} onClick={expandPlot}>Xác nhận khai hoang</button>
        </Sheet>, document.body,
      )}
      {toast && (
        <div className="panel alert" role="alert" style={{ position: "fixed", top: 12, left: "50%", translate: "-50% 0", zIndex: 30, padding: "8px 14px" }}>
          {toast}
        </div>
      )}
      {/* xem dạng khách (chưa có phiên hoặc API tắt lúc mở trang): chừa lối đăng nhập để chơi thật */}
      {guest && (
        <div className="panel" style={{ position: "absolute", top: 12, left: 12, padding: "8px 12px", display: "flex", gap: 10, alignItems: "center" }}>
          <span>Đang xem dạng khách</span>
          <button className="btn btn-primary" onClick={() => router.push("/login")}>Đăng nhập để chơi</button>
        </div>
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

