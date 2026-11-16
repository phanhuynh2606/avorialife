"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ApiRoutes } from "@avoria/contracts";
import { api } from "../lib/api";
import { usePanelAction } from "./usePanelAction";

interface FarmSocialProps { onChanged: () => void }
interface Dog { owned: boolean; tier: number; guarding: boolean; fedUntil: string | null; catchChance: number }
interface FarmLog { kind: string; actor: { username: string; displayName: string }; at: string; detail: unknown }

export function FarmSocial({ onChanged }: FarmSocialProps) {
  const [dog, setDog] = useState<Dog | null>(null);
  const [logs, setLogs] = useState<FarmLog[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [username, setUsername] = useState("");
  const [playerId, setPlayerId] = useState("");
  const [plot, setPlot] = useState(0);
  const [tree, setTree] = useState("");
  const [action, setAction] = useState("WATER");
  const load = useCallback(async () => {
    try {
      const [d, l] = await Promise.all([api<Dog>(ApiRoutes.SOCIAL.DOG), api<FarmLog[]>(ApiRoutes.SOCIAL.FARM_LOG)]);
      setDog(d); setLogs(l); setLoadError(false);
    } catch (e) { setLoadError(true); throw e; }
  }, []);
  useEffect(() => { void load().catch(() => undefined); }, [load]);
  const { busy, error, act } = usePanelAction(load, onChanged);
  const farm = `${ApiRoutes.SOCIAL.FARMS}/${encodeURIComponent(username.trim())}`;
  return <div className="gpn-qlist">
    {loadError && <div className="gpn-err">Không tải được dữ liệu vườn. <button className="gpn-btn sm" onClick={() => void load().catch(() => undefined)}>Thử lại</button></div>}
    {error && <div className="gpn-err">{error}</div>}
    <label className="gpn-label">ID vườn <input value={username} onChange={(e) => setUsername(e.target.value)} /></label>
    <label className="gpn-label">Số ô (từ 0) <input type="number" min={0} value={plot} onChange={(e) => setPlot(Number(e.target.value))} /></label>
    <select aria-label="Cách giúp" value={action} onChange={(e) => setAction(e.target.value)}><option value="WATER">Tưới</option><option value="CURE_BUG">Bắt sâu</option><option value="WEED">Nhổ cỏ</option></select>
    <div className="gpn-factions"><button className="gpn-btn sm" disabled={busy || !username.trim()} onClick={() => void act(`${farm}/help`, { plotIndex: plot, action })}>Giúp vườn</button><button className="gpn-btn sm alt" disabled={busy || !username.trim()} onClick={() => void act(`${farm}/steal`, { plotIndex: plot })}>Vặt ở ô</button></div>
    <label className="gpn-label">Mã cây ăn quả <input value={tree} onChange={(e) => setTree(e.target.value)} /></label><button className="gpn-btn sm alt" disabled={busy || !username.trim() || !tree.trim()} onClick={() => void act(`${farm}/steal`, { treeCode: tree.trim() })}>Vặt quả</button>
    <button className="gpn-btn sm danger" disabled={busy || !username.trim()} onClick={() => void act(ApiRoutes.SOCIAL.BLOCKS, { username: username.trim() })}>Chặn ID vườn</button>
    <label className="gpn-label">Player UUID để bỏ chặn <input value={playerId} onChange={(e) => setPlayerId(e.target.value)} /></label><button className="gpn-btn sm alt" disabled={busy || !playerId.trim()} onClick={() => void act(`${ApiRoutes.SOCIAL.BLOCKS}/${encodeURIComponent(playerId.trim())}`, undefined, "DELETE")}>Bỏ chặn</button>
    {dog && <div className="gpn-fcard"><div className="gpn-finfo"><strong>Chó canh: {dog.owned ? `bậc ${dog.tier}` : "chưa có"}</strong><small>{dog.guarding ? `Canh đến ${dog.fedUntil ? new Date(dog.fedUntil).toLocaleString("vi-VN") : ""}` : "Không canh"} · {Math.round(dog.catchChance * 100)}%</small></div>{(dog.owned ? ["feed", "upgrade"] : ["buy"]).map((a) => <button className="gpn-btn sm" key={a} disabled={busy} onClick={() => void act(`${ApiRoutes.SOCIAL.DOG}/${a}`)}>{a === "buy" ? "Mua" : a === "feed" ? "Cho ăn" : "Nâng cấp"}</button>)}</div>}
    <strong>Nhật ký vườn</strong>{logs.length ? logs.map((entry, i) => <div className="gpn-fcard" key={`${entry.at}-${i}`}>{entry.actor.displayName} · {entry.kind} · {new Date(entry.at).toLocaleString("vi-VN")}</div>) : <div className="gpn-empty">Chưa có hoạt động.</div>}
  </div>;
}
