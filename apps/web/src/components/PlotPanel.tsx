"use client";

import { CROPS_CONFIG } from "@avoria/game-config";
import type { FarmPlotView, FarmTreeView } from "@avoria/game-client/bridge";
import React, { useEffect, useState } from "react";
import { api, ApiError } from "../lib/api";
import { Sheet, useEscape } from "./ui";

export interface FarmItem { code: string; name: string; type: string; quantity: number }
export interface TreeView extends FarmTreeView { name: string; ripe: boolean }

export function remaining(due: string | null, offset: number, now: number) {
  if (!due) return "—";
  const seconds = Math.max(0, Math.ceil((Date.parse(due) - now - offset) / 1000));
  // dạng đồng hồ gọn: 1:54 / 2:05:09
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), sec = String(seconds % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

interface PlotPanelProps {
  plot: FarmPlotView;
  /** Toạ độ màn hình phía trên ô (cảnh 3D gửi qua openPlot) để đặt bảng ngay cạnh ô. */
  at: [number, number];
  items: FarmItem[];
  offset: number;
  onClose: () => void;
  onChanged: () => Promise<void>;
  /** Vẽ trước kết quả lên ô (lạc quan) trước khi server trả lời. */
  onPatch: (patch: Partial<FarmPlotView>) => void;
  onError: (message: string) => void;
}

export function PlotPanel({ plot, at, items, offset, onClose, onChanged, onPatch, onError }: PlotPanelProps) {
  useEscape(onClose);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  // Phản hồi ngay: vẽ trước kết quả dự kiến lên ô và đóng bảng, gửi server chạy nền (DB ở xa, mỗi thao tác ~1 giây);
  // server từ chối thì trang hoàn lại bằng dữ liệu thật và báo lỗi
  function act(path: string, body: object, patch: Partial<FarmPlotView>) {
    onPatch(patch);
    onClose();
    api(`v1/farming/${path}`, { method: "POST", body: JSON.stringify({ plotIndex: plot.plotIndex, ...body }) })
      .catch((e) => onError(e instanceof ApiError ? e.message : "Không thực hiện được thao tác."))
      .finally(() => void onChanged().catch(() => undefined));
  }
  const nowIso = () => new Date(Date.now() + offset).toISOString();
  const plant = (code: string) =>
    act("plant", { seedItemCode: code }, {
      status: "GROWING", cropKey: code, plantedAt: nowIso(), hasWater: false, hasBug: false, hasWeed: false, fertilized: false,
      harvestDueAt: new Date(Date.now() + offset + (CROPS_CONFIG[code]?.growSeconds ?? 60) * 1000).toISOString(),
    });
  const EMPTY: Partial<FarmPlotView> = { status: "EMPTY", cropKey: null, plantedAt: null, harvestDueAt: null, hasWater: false, hasBug: false, hasWeed: false, fertilized: false };
  const seeds = items.filter((i) => i.code.startsWith("seed_") && i.quantity > 0);
  const fertilizers = items.filter((i) => i.code.startsWith("fert_") && i.quantity > 0);
  const crop = plot.cropKey ? CROPS_CONFIG[plot.cropKey] : undefined;
  const status = { EMPTY: "Đất trống", GROWING: "Đang lớn", READY: "Chín rồi!", WITHERED: "Héo mất rồi" }[plot.status];
  const t0 = plot.plantedAt ? Date.parse(plot.plantedAt) : 0, t1 = plot.harvestDueAt ? Date.parse(plot.harvestDueAt) : 0;
  const pct = t1 > t0 ? Math.min(100, Math.max(0, ((now + offset - t0) / (t1 - t0)) * 100)) : 0;
  // đặt bên phải ô, lệch lên trên; sát mép phải thì lật sang trái; luôn nằm trong màn hình
  const W = 248, left = at[0] + 28 + W > window.innerWidth - 8 ? at[0] - 28 - W : at[0] + 28;
  const top = Math.min(Math.max(16, at[1] - 70), window.innerHeight - 300);
  return <>
    {/* bấm ra ngoài bảng thì đóng (lớp trong suốt, không che cảnh) */}
    <div style={{ position: "fixed", inset: 0, zIndex: 19 }} onClick={onClose} />
    <section className="gp" role="dialog" aria-label={`Ô đất ${plot.plotIndex + 1}`} style={{ left: Math.max(8, left), top }}>
      <div className="gp-ribbon">Ô đất {plot.plotIndex + 1}</div>
      <button type="button" className="gp-x" onClick={onClose} aria-label="Đóng">✕</button>
      <div className="gp-head">
        <span className="gp-crop">{plot.status === "WITHERED" ? "🥀" : plot.cropKey ? cropIcon(plot.cropKey) : "🟫"}</span>
        <div>
          <div className="gp-name">{crop?.name ?? "Chưa trồng gì"}</div>
          <div className={`gp-status s-${plot.status}`}>{status}</div>
        </div>
      </div>
      {plot.status === "GROWING" && (
        <div className="gp-bar">
          <i style={{ width: `${pct}%` }} />
          <span>⏳ {remaining(plot.harvestDueAt, offset, now)}</span>
        </div>
      )}
      {plot.status === "GROWING" && (
        <div className="gp-flags">
          <span className={plot.hasWater ? "ok" : "bad"}>💧 {plot.hasWater ? "Đã tưới" : "Khô"}</span>
          {plot.hasBug && <span className="bad">🐛 Có sâu</span>}
          {plot.hasWeed && <span className="bad">🌿 Có cỏ</span>}
          {plot.fertilized && <span className="ok">✨ Đã bón</span>}
        </div>
      )}
      {plot.status === "EMPTY" && (seeds.length ? (
        <>
          <div className="gp-label">Chọn hạt để gieo</div>
          <div className="gp-seeds">
            {seeds.map((item) => (
              <button type="button" key={item.code} className="gp-seed" onClick={() => plant(item.code)} title={item.name}>
                <span className="ic">{cropIcon(item.code)}</span>
                <b>{item.quantity}</b>
                <small>{CROPS_CONFIG[item.code]?.name ?? item.name}</small>
              </button>
            ))}
          </div>
        </>
      ) : <div className="gp-empty">Túi chưa có hạt giống, ghé Chú Sáu ngoài ngõ mua nhé!</div>)}
      {plot.status === "GROWING" && (
        <div className="gp-acts">
          <GpAct icon="💧" label="Tưới" warn={!plot.hasWater} onClick={() => act("care", { action: "WATER" }, { hasWater: true })} />
          <GpAct icon="🐛" label="Bắt sâu" warn={plot.hasBug} onClick={() => act("care", { action: "CURE_BUG" }, { hasBug: false })} />
          <GpAct icon="🌿" label="Làm cỏ" warn={plot.hasWeed} onClick={() => act("care", { action: "WEED" }, { hasWeed: false })} />
          {!plot.fertilized && fertilizers.slice(0, 1).map((item) => <GpAct key={item.code} icon="✨" label={`Bón (${item.quantity})`} onClick={() => act("fertilize", { fertilizerCode: item.code }, { fertilized: true })} />)}
        </div>
      )}
      {plot.status === "READY" && <button type="button" className="gp-big" onClick={() => act("harvest", {}, EMPTY)}>🧺 Thu hoạch</button>}
      {plot.status === "WITHERED" && <button type="button" className="gp-big dull" onClick={() => act("clear", {}, EMPTY)}>⛏️ Dọn cây héo</button>}
    </section>
  </>;
}

/** Nút tròn có biểu tượng; `warn` = việc nên làm ngay (đất khô, có sâu/cỏ) thì sáng vàng và nhún nhẹ. */
function GpAct({ icon, label, onClick, warn }: { icon: string; label: string; onClick: () => void; warn?: boolean }) {
  return (
    <button type="button" className={`gp-act${warn ? " warn" : ""}`} onClick={onClick}>
      <span className="ic">{icon}</span>
      <span>{label}</span>
    </button>
  );
}

const ICONS: Record<string, string> = {
  wheat: "🌾", carrot: "🥕", corn: "🌽", tomato: "🍅", strawberry: "🍓", potato: "🥔", watermelon: "🍉", peanut: "🥜",
  sunflower: "🌻", onion: "🧅", aloe: "🪴", pumpkin: "🎃", chili: "🌶️", sugarcane: "🎋", rose: "🌹",
};
export const cropIcon = (code: string) => ICONS[code.replace(/^seed_/, "")] ?? "🌱";

interface TreePanelProps { tree: TreeView; offset: number; onClose: () => void; onChanged: () => Promise<void>; onError: (message: string) => void }
export function TreePanel({ tree, offset, onClose, onChanged, onError }: TreePanelProps) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  // hái chạy nền như ô đất: đóng bảng ngay, lỗi thì trang báo
  function harvest() {
    onClose();
    api("v1/trees/harvest", { method: "POST", body: JSON.stringify({ treeCode: tree.code }) })
      .catch((e) => onError(e instanceof ApiError ? e.message : "Không hái được quả."))
      .finally(() => void onChanged().catch(() => undefined));
  }
  const ripe = tree.owned && tree.readyAt !== null && Date.parse(tree.readyAt) <= now + offset;
  return <Sheet title={tree.name} onClose={onClose}>
    {!tree.owned ? <p>Bạn chưa sở hữu cây này.</p> : ripe ? <button className="btn btn-primary" onClick={harvest}>Hái quả</button> : <p>Quả chín sau: {remaining(tree.readyAt, offset, now)}</p>}
  </Sheet>;
}
