"use client";

import { CROPS_CONFIG } from "@avoria/game-config";
import type { FarmPlotView, FarmTreeView } from "@avoria/game-client/bridge";
import React, { useEffect, useRef, useState } from "react";
import { api, ApiError } from "../lib/api";
import { Sheet } from "./ui";

export interface FarmItem { code: string; name: string; type: string; quantity: number }
export interface TreeView extends FarmTreeView { name: string; ripe: boolean }

export function remaining(due: string | null, offset: number, now: number) {
  if (!due) return "—";
  const seconds = Math.max(0, Math.ceil((Date.parse(due) - now - offset) / 1000));
  return `${Math.floor(seconds / 3600)} giờ ${Math.floor(seconds % 3600 / 60)} phút ${seconds % 60} giây`;
}

interface PlotPanelProps {
  plot: FarmPlotView;
  items: FarmItem[];
  offset: number;
  onClose: () => void;
  onChanged: () => Promise<void>;
}

export function PlotPanel({ plot, items, offset, onClose, onChanged }: PlotPanelProps) {
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  async function act(path: string, body: object) {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setError(null);
    try {
      await api(`v1/farming/${path}`, { method: "POST", body: JSON.stringify({ plotIndex: plot.plotIndex, ...body }) });
      try { await onChanged(); } catch { setError("Thao tác đã thành công nhưng chưa tải lại được dữ liệu."); }
    } catch (e) { setError(e instanceof ApiError ? e.message : "Không thực hiện được thao tác."); }
    finally { busyRef.current = false; setBusy(false); }
  }
  const seeds = items.filter((i) => i.code.startsWith("seed_") && i.quantity > 0);
  const fertilizers = items.filter((i) => i.code.startsWith("fert_") && i.quantity > 0);
  const status = { EMPTY: "Đất trống", GROWING: "Đang lớn", READY: "Đã chín", WITHERED: "Đã héo" }[plot.status];
  return <Sheet title={`Ô đất ${plot.plotIndex + 1}`} onClose={onClose}>
    <p>Cây trồng: {(plot.cropKey ? CROPS_CONFIG[plot.cropKey]?.name : null) ?? plot.cropKey ?? "Chưa có"}</p>
    <p>Trạng thái: {status}</p>
    {plot.status === "GROWING" && <p>Còn lại: {remaining(plot.harvestDueAt, offset, now)}</p>}
    {plot.status !== "EMPTY" && <p>{plot.hasWater ? "Đã tưới" : "Khô"} · {plot.hasBug ? "Có sâu" : "Không có sâu"} · {plot.hasWeed ? "Có cỏ" : "Không có cỏ"} · {plot.fertilized ? "Đã bón phân" : "Chưa bón phân"}</p>}
    {error && <p className="alert" role="alert">{error}</p>}
    <div style={{ display: "grid", gap: 8 }}>
      {plot.status === "EMPTY" && (seeds.length ? seeds.map((item) => <button className="btn" disabled={busy} key={item.code} onClick={() => act("plant", { seedItemCode: item.code })}>Gieo {item.name} (có {item.quantity})</button>) : <p>Không có hạt giống trong túi.</p>)}
      {plot.status === "GROWING" && <>
        <button className="btn" disabled={busy} onClick={() => act("care", { action: "WATER" })}>Tưới nước</button>
        <button className="btn" disabled={busy} onClick={() => act("care", { action: "CURE_BUG" })}>Bắt sâu</button>
        <button className="btn" disabled={busy} onClick={() => act("care", { action: "WEED" })}>Làm cỏ</button>
        {!plot.fertilized && fertilizers.map((item) => <button className="btn" disabled={busy} key={item.code} onClick={() => act("fertilize", { fertilizerCode: item.code })}>Bón {item.name} (có {item.quantity})</button>)}
      </>}
      {plot.status === "READY" && <button className="btn btn-primary" disabled={busy} onClick={() => act("harvest", {})}>Thu hoạch</button>}
      {plot.status === "WITHERED" && <button className="btn" disabled={busy} onClick={() => act("clear", {})}>Dọn cây héo</button>}
    </div>
  </Sheet>;
}

interface TreePanelProps { tree: TreeView; offset: number; onClose: () => void; onChanged: () => Promise<void> }
export function TreePanel({ tree, offset, onClose, onChanged }: TreePanelProps) {
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  async function harvest() {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setError(null);
    try {
      await api("v1/trees/harvest", { method: "POST", body: JSON.stringify({ treeCode: tree.code }) });
      try { await onChanged(); } catch { setError("Đã hái quả nhưng chưa tải lại được dữ liệu."); }
    } catch (e) { setError(e instanceof ApiError ? e.message : "Không hái được quả."); }
    finally { busyRef.current = false; setBusy(false); }
  }
  const ripe = tree.owned && tree.readyAt !== null && Date.parse(tree.readyAt) <= now + offset;
  return <Sheet title={tree.name} onClose={onClose}>
    {error && <p className="alert" role="alert">{error}</p>}
    {!tree.owned ? <p>Bạn chưa sở hữu cây này.</p> : ripe ? <button className="btn btn-primary" disabled={busy} onClick={harvest}>Hái quả</button> : <p>Quả chín sau: {remaining(tree.readyAt, offset, now)}</p>}
  </Sheet>;
}
