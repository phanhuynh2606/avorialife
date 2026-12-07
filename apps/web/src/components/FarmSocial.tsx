"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ApiRoutes, PET_SPOUSE_CARE, type PetsView } from "@avoria/contracts";
import { api } from "../lib/api";
import { usePanelAction } from "../hooks/use-panel-action";
import { PET_ROLE } from "@avoria/game-config";
import { ItemIcon } from "./ItemIcon";
import type { FriendPlayer } from "./FriendsPanel";

interface FarmSocialProps { onChanged: () => void }
interface FarmLog { kind: string; actor: { username: string; displayName: string }; at: string; detail: Record<string, unknown> | null }

const CARE: Record<string, string> = { WATER: "tưới nước", CURE_BUG: "bắt sâu", WEED: "nhổ cỏ" };

/** Câu nhật ký cho chủ vườn đọc (thay mã kỹ thuật HELP/STEAL…). */
function logLine({ kind, detail }: FarmLog): { text: string; item?: string } {
  const d = detail ?? {};
  const plot = typeof d.plotIndex === "number" ? ` ô ${d.plotIndex + 1}` : "";
  switch (kind) {
    case "VISIT": return { text: "ghé thăm vườn" };
    case "HEART": return { text: "thả tim vườn của bạn" };
    case "HELP":
    case "COUPLE_HELP": return { text: `${CARE[String(d.action)] ?? "chăm"} giúp${plot}` };
    case PET_SPOUSE_CARE.PET: return { text: `vuốt ve ${d.petName ?? "thú cưng"} giúp bạn` };
    case PET_SPOUSE_CARE.FEED: return { text: `cho ${d.petName ?? "thú cưng"} ăn giúp bạn` };
    case "GIFT": return { text: `tặng ${d.quantity ?? ""} món qua Hộp thư`, item: String(d.itemCode ?? "") || undefined };
    case "STEAL": return { text: `vặt trộm ${d.quantity ?? 1}`, item: String(d.itemCode ?? "") || undefined };
    case "STEAL_CAUGHT": return { text: `bị chó canh bắt quả tang, nộp phạt ${d.fine ?? ""} Xu` };
    default: return { text: "có hoạt động trong vườn" };
  }
}

/** Tab Vườn trong Bạn bè: nhật ký vườn, chó canh và danh sách người đã chặn. */
export function FarmSocial({ onChanged }: FarmSocialProps) {
  const [pets, setPets] = useState<PetsView | null>(null);
  const [logs, setLogs] = useState<FarmLog[]>([]);
  const [blocked, setBlocked] = useState<FriendPlayer[]>([]);
  const [loadError, setLoadError] = useState(false);
  const load = useCallback(async () => {
    try {
      const [d, l, b] = await Promise.all([
        api<PetsView>(ApiRoutes.PETS),
        api<FarmLog[]>(ApiRoutes.SOCIAL.FARM_LOG),
        api<FriendPlayer[]>(ApiRoutes.SOCIAL.BLOCKS),
      ]);
      setPets(d); setLogs(l); setBlocked(b); setLoadError(false);
    } catch (e) { setLoadError(true); throw e; }
  }, []);
  useEffect(() => { void load().catch(() => undefined); }, [load]);
  const { busy, error, act } = usePanelAction(load, onChanged);
  const dog = pets?.pets.find((pet) => pet.role === PET_ROLE.GUARD);
  const foodPrice = dog && pets?.config.species[dog.species]?.foodPriceXu;
  return <div className="gpn-qlist">
    {loadError && <div className="gpn-err">Không tải được dữ liệu vườn. <button className="gpn-btn sm" onClick={() => void load().catch(() => undefined)}>Thử lại</button></div>}
    {error && <div className="gpn-err">{error}</div>}
    {dog && <div className="gpn-fcard"><div className="gpn-finfo"><strong>{dog.name} · Chó canh bậc {dog.tier}</strong></div><button className="gpn-btn sm" disabled={busy} onClick={() => void act(`${ApiRoutes.PETS}/${dog.id}/feed`, {})}>Cho ăn ({foodPrice} Xu)</button></div>}
    <strong className="gpn-label">Nhật ký vườn</strong>
    {logs.length ? logs.map((entry, i) => {
      const line = logLine(entry);
      return <div className="gpn-fcard" key={`${entry.at}-${i}`}>
        <div className="gpn-finfo">
          <strong>{entry.actor.displayName} {line.text} {line.item && <ItemIcon code={line.item} size={18} />}</strong>
          <small>{new Date(entry.at).toLocaleString("vi-VN")}</small>
        </div>
      </div>;
    }) : <div className="gpn-empty">Chưa có hoạt động.</div>}
    <strong className="gpn-label">Đã chặn</strong>
    {blocked.length ? blocked.map((p) => <div className="gpn-fcard" key={p.id}>
      <div className="gpn-finfo"><strong>{p.displayName}</strong><small className="num">ID: {p.username}</small></div>
      <button className="gpn-btn sm alt" disabled={busy} onClick={() => void act(`${ApiRoutes.SOCIAL.BLOCKS}/${encodeURIComponent(p.id)}`, undefined, "DELETE")}>Bỏ chặn</button>
    </div>) : <div className="gpn-empty">Bạn chưa chặn ai. Muốn chặn thì bấm vào nhân vật ngoài phố → Chặn.</div>}
  </div>;
}
