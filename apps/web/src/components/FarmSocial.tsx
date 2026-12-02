"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ApiRoutes, type PetsView } from "@avoria/contracts";
import { api } from "../lib/api";
import { usePanelAction } from "../hooks/use-panel-action";
import { PET_ROLE } from "@avoria/game-config";

interface FarmSocialProps { onChanged: () => void }
interface FarmLog { kind: string; actor: { username: string; displayName: string }; at: string; detail: unknown }

export function FarmSocial({ onChanged }: FarmSocialProps) {
  const [pets, setPets] = useState<PetsView | null>(null);
  const [logs, setLogs] = useState<FarmLog[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [username, setUsername] = useState("");
  const [playerId, setPlayerId] = useState("");
  const [plot, setPlot] = useState(0);
  const [tree, setTree] = useState("");
  const [action, setAction] = useState("WATER");
  const load = useCallback(async () => {
    try {
      const [d, l] = await Promise.all([api<PetsView>(ApiRoutes.PETS), api<FarmLog[]>(ApiRoutes.SOCIAL.FARM_LOG)]);
      setPets(d); setLogs(l); setLoadError(false);
    } catch (e) { setLoadError(true); throw e; }
  }, []);
  useEffect(() => { void load().catch(() => undefined); }, [load]);
  const { busy, error, act } = usePanelAction(load, onChanged);
  const dog = pets?.pets.find((pet) => pet.role === PET_ROLE.GUARD);
  const foodPrice = dog && pets?.config.species[dog.species]?.foodPriceXu;
  const farm = `${ApiRoutes.SOCIAL.FARMS}/${encodeURIComponent(username.trim())}`;
  return <div className="gpn-qlist">
    {loadError && <div className="gpn-err">Không tải được dữ liệu vườn. <button className="gpn-btn sm" onClick={() => void load().catch(() => undefined)}>Thử lại</button></div>}
    {error && <div className="gpn-err">{error}</div>}
    <section className="gpn-section">
      <h3>Tương tác vườn bạn</h3>
      <div className="gpn-row-wrap">
        <label className="gpn-label">ID vườn <input value={username} onChange={(e) => setUsername(e.target.value)} /></label>
        <label className="gpn-label">Số ô (từ 0) <input style={{ width: 76 }} type="number" min={0} value={plot} onChange={(e) => setPlot(Number(e.target.value))} /></label>
        <select aria-label="Cách giúp" value={action} onChange={(e) => setAction(e.target.value)}><option value="WATER">Tưới</option><option value="CURE_BUG">Bắt sâu</option><option value="WEED">Nhổ cỏ</option></select>
      </div>
      <div className="gpn-row-wrap">
        <button className="gpn-btn sm" disabled={busy || !username.trim()} onClick={() => void act(`${farm}/help`, { plotIndex: plot, action })}>Giúp vườn</button>
        <button className="gpn-btn sm alt" disabled={busy || !username.trim()} onClick={() => void act(`${farm}/steal`, { plotIndex: plot })}>Vặt ở ô</button>
        <button className="gpn-btn sm danger" disabled={busy || !username.trim()} onClick={() => void act(ApiRoutes.SOCIAL.BLOCKS, { username: username.trim() })}>Chặn ID vườn</button>
      </div>
      <div className="gpn-row-wrap">
        <label className="gpn-label">Mã cây ăn quả <input value={tree} onChange={(e) => setTree(e.target.value)} /></label>
        <button className="gpn-btn sm alt" disabled={busy || !username.trim() || !tree.trim()} onClick={() => void act(`${farm}/steal`, { treeCode: tree.trim() })}>Vặt quả</button>
      </div>
      <div className="gpn-row-wrap">
        <label className="gpn-label">Player UUID để bỏ chặn <input value={playerId} onChange={(e) => setPlayerId(e.target.value)} /></label>
        <button className="gpn-btn sm alt" disabled={busy || !playerId.trim()} onClick={() => void act(`${ApiRoutes.SOCIAL.BLOCKS}/${encodeURIComponent(playerId.trim())}`, undefined, "DELETE")}>Bỏ chặn</button>
      </div>
    </section>
    {dog && <div className="gpn-fcard"><div className="gpn-finfo"><strong>{dog.name} · Chó canh bậc {dog.tier}</strong></div><button className="gpn-btn sm" disabled={busy} onClick={() => void act(`${ApiRoutes.PETS}/${dog.id}/feed`)}>Cho ăn ({foodPrice} Xu)</button></div>}
    <strong className="gpn-label">Nhật ký vườn</strong>
    {logs.length ? logs.map((entry, i) => <div className="gpn-fcard" key={`${entry.at}-${i}`}><div className="gpn-finfo"><strong>{entry.actor.displayName}</strong><small>{entry.kind} · {new Date(entry.at).toLocaleString("vi-VN")}</small></div></div>) : <div className="gpn-empty">Chưa có hoạt động.</div>}
  </div>;
}
