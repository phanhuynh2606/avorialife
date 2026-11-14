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
  return `${Math.floor(seconds / 3600)} giờ ${Math.floor(seconds % 3600 / 60)} phút ${seconds % 60} giây`;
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
  const status = { EMPTY: "Đất trống", GROWING: "Đang lớn", READY: "Đã chín", WITHERED: "Đã héo" }[plot.status];
  // đặt bên phải ô, lệch lên trên; sát mép phải thì lật sang trái; luôn nằm trong màn hình
  const W = 260, left = at[0] + 24 + W > window.innerWidth - 8 ? at[0] - 24 - W : at[0] + 24;
  const top = Math.min(Math.max(8, at[1] - 60), window.innerHeight - 280);
  return <>
    {/* bấm ra ngoài bảng thì đóng (lớp trong suốt, không che cảnh) */}
    <div style={{ position: "fixed", inset: 0, zIndex: 19 }} onClick={onClose} />
    <section className="lg-pop lg-surface" role="dialog" aria-label={`Ô đất ${plot.plotIndex + 1}`} style={{ left: Math.max(8, left), top, zIndex: 20 }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
      <strong>Ô đất {plot.plotIndex + 1}</strong>
      <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Đóng" style={{ minHeight: 32, width: 32, padding: 0 }}>✕</button>
    </div>
    <p>Cây trồng: {(plot.cropKey ? CROPS_CONFIG[plot.cropKey]?.name : null) ?? plot.cropKey ?? "Chưa có"}</p>
    <p>Trạng thái: {status}</p>
    {plot.status === "GROWING" && <p>Còn lại: {remaining(plot.harvestDueAt, offset, now)}</p>}
    {plot.status !== "EMPTY" && <p>{plot.hasWater ? "Đã tưới" : "Khô"} · {plot.hasBug ? "Có sâu" : "Không có sâu"} · {plot.hasWeed ? "Có cỏ" : "Không có cỏ"} · {plot.fertilized ? "Đã bón phân" : "Chưa bón phân"}</p>}
    <div style={{ display: "grid", gap: 8 }}>
      {plot.status === "EMPTY" && (seeds.length ? seeds.map((item) => <button className="btn" key={item.code} onClick={() => plant(item.code)}>Gieo {item.name} (có {item.quantity})</button>) : <p>Không có hạt giống trong túi.</p>)}
      {plot.status === "GROWING" && <>
        <button className="btn" onClick={() => act("care", { action: "WATER" }, { hasWater: true })}>Tưới nước</button>
        <button className="btn" onClick={() => act("care", { action: "CURE_BUG" }, { hasBug: false })}>Bắt sâu</button>
        <button className="btn" onClick={() => act("care", { action: "WEED" }, { hasWeed: false })}>Làm cỏ</button>
        {!plot.fertilized && fertilizers.map((item) => <button className="btn" key={item.code} onClick={() => act("fertilize", { fertilizerCode: item.code }, { fertilized: true })}>Bón {item.name} (có {item.quantity})</button>)}
      </>}
      {plot.status === "READY" && <button className="btn btn-primary" onClick={() => act("harvest", {}, EMPTY)}>Thu hoạch</button>}
      {plot.status === "WITHERED" && <button className="btn" onClick={() => act("clear", {}, EMPTY)}>Dọn cây héo</button>}
    </div>
  </section>
  </>;
}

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
