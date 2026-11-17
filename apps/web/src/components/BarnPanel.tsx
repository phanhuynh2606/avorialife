"use client";

import { LIVESTOCK_CONFIG, barnOf, type BarnType, type Species } from "@avoria/game-config";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../lib/api";
import { Icon } from "./icons";
import { ItemIcon } from "./ItemIcon";
import { GamePanel } from "./ui";

type AnimalView = { id: string; species: Species; pendingCycles: number; readyAt: string | null };
export type BarnView = { type: BarnType; tier: number; capacity: number; feedPortions: number; troughCapacity: number; animals: AnimalView[] };

const TITLE: Record<string, string> = { CHICKEN: "Chuồng gà", COW: "Chuồng bò", PIG: "Chuồng lợn" };

/** Bảng chuồng (v1/livestock): xây/nâng chuồng, mua con giống, mua cám, đổ máng, nhận sản phẩm. Giá chỉ để hiển thị, server quyết. */
export function BarnPanel({ type, offset, onClose, onChanged, onError }: {
  type: BarnType;
  offset: number;
  onClose: () => void;
  onChanged: () => void;
  onError: (msg: string) => void;
}) {
  const [barn, setBarn] = useState<BarnView | null | undefined>(undefined);
  const [loadErr, setLoadErr] = useState(false);
  // Giữ key của thao tác chưa rõ kết quả (lỗi mạng): bấm lại cùng thao tác thì server trả kết quả cũ, không trừ 2 lần
  const pending = useRef<{ sig: string; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [now, setNow] = useState(() => Date.now() + offset);
  const owner = LIVESTOCK_CONFIG[type];
  const species = (Object.values(LIVESTOCK_CONFIG)).filter((c) => barnOf(c) === type).sort((a, b) => a.unlockLevel - b.unlockLevel);

  const load = useCallback(async () => {
    try {
      const all = await api<BarnView[]>("v1/livestock/barns");
      setBarn(all.find((b) => b.type === type) ?? null);
      setLoadErr(false);
    } catch {
      setLoadErr(true);
    }
  }, [type]);

  useEffect(() => {
    void load();
    const id = setInterval(() => setNow(Date.now() + offset), 1000);
    return () => clearInterval(id);
  }, [load, offset, onError]);

  // Thao tác có tiền/vật phẩm: lỗi mạng giữ key để thử lại an toàn; server đã trả lời (ApiError) thì bỏ key
  async function act(path: string, body: object) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    const sig = path + JSON.stringify(body);
    if (pending.current?.sig !== sig) pending.current = { sig, key: crypto.randomUUID() };
    try {
      await api(`v1/livestock/${path}`, { method: "POST", headers: { "Idempotency-Key": pending.current.key }, body: JSON.stringify(body) });
      pending.current = null;
    } catch (e) {
      if (e instanceof ApiError) pending.current = null;
      onError(e instanceof ApiError ? e.message : "Mất kết nối, bấm lại để thử tiếp.");
    } finally {
      // Thành công hay lỗi vẫn tải lại chuồng + HUD để thấy trạng thái thật
      await load();
      onChanged();
      busyRef.current = false;
      setBusy(false);
    }
  }

  // Đến readyAt là coi như có hàng: server quyết toán chu kỳ khi nhận
  const isReady = (a: AnimalView) => a.pendingCycles > 0 || (!!a.readyAt && Date.parse(a.readyAt) <= now);
  const ready = barn?.animals.filter(isReady).length ?? 0;
  const nextTier = owner.tiers?.find((t) => t.tier === (barn?.tier ?? 0) + 1);
  const left = (a: AnimalView) => {
    if (isReady(a)) return "Có hàng";
    if (!a.readyAt) return "Đói";
    const s = Math.max(0, Math.ceil((Date.parse(a.readyAt) - now) / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  };

  return (
    <GamePanel title={TITLE[type] ?? "Chuồng"} icon={<Icon.bag />} onClose={onClose} size="sm"
      footer={barn ? (
        <>
          <span className="gpn-foot-hint">Máng: <b>{barn.feedPortions}/{barn.troughCapacity}</b> · Vật nuôi: <b>{barn.animals.length}/{barn.capacity}</b></span>
          {nextTier && <button type="button" className="gpn-btn alt" disabled={busy} onClick={() => act("upgrade", { type })}>Nâng bậc {nextTier.tier} · {nextTier.costXu} Xu</button>}
        </>
      ) : undefined}>
      {barn === undefined && (loadErr
        ? <div className="gpn-empty">Không tải được chuồng. <button type="button" className="gpn-btn alt" onClick={() => void load()}>Thử lại</button></div>
        : <div className="gpn-empty">Đang tải…</div>)}
      {barn === null && owner.tiers && (
        <div className="gpn-soon">
          <b>Chưa có {TITLE[type]?.toLowerCase()}</b>
          <p>Cần Cấp {owner.tiers[0]!.unlockLevel} · {owner.tiers[0]!.costXu} Xu</p>
          <button type="button" className="gpn-btn" disabled={busy} onClick={() => act("build", { type })}>Xây chuồng</button>
        </div>
      )}
      {barn && (
        <div style={{ display: "grid", gap: 12 }}>
          {barn.animals.length === 0 ? <div className="gpn-empty">Chuồng trống, mua con giống bên dưới.</div> : (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {barn.animals.map((a) => (
                <span key={a.id} className="gpn-label" style={{ padding: "6px 10px", borderRadius: 10, background: "rgba(0,0,0,.25)" }}>
                  {LIVESTOCK_CONFIG[a.species].name} · {left(a)}
                </span>
              ))}
            </div>
          )}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {species.map((c) => (
              <button key={c.type} type="button" className="gpn-btn alt" disabled={busy || barn.animals.length >= barn.capacity}
                onClick={() => act("animals/buy", { species: c.type })}>Mua {c.name} · {c.animalCostXu} Xu</button>
            ))}
          </div>
          {owner.feed && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <ItemIcon code={owner.feed.code} size={32} />
              <button type="button" className="gpn-btn alt" disabled={busy} onClick={() => act("feed/buy", { type, bags: 1 })}>
                Mua 1 bao {owner.feed.name} · {owner.feed.bagPriceXu} Xu
              </button>
              <button type="button" className="gpn-btn" disabled={busy || barn.feedPortions >= barn.troughCapacity} onClick={() => act("fill", { type, useCrops: false })}>Đổ máng</button>
              <button type="button" className="gpn-btn alt" disabled={busy || barn.feedPortions >= barn.troughCapacity} onClick={() => act("fill", { type, useCrops: true })}>Đổ máng (bù nông sản)</button>
            </div>
          )}
          {owner.kind === "MEAT" ? (
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="gpn-btn" disabled={busy || ready === 0} onClick={() => act("collect", { type, mode: "WHOLE" })}>Bán nguyên con ({ready})</button>
              <button type="button" className="gpn-btn alt" disabled={busy || ready === 0} onClick={() => act("collect", { type, mode: "CUT" })}>Xẻ thịt</button>
            </div>
          ) : (
            <button type="button" className="gpn-btn" disabled={busy || ready === 0} onClick={() => act("collect", { type })}>Nhận sản phẩm ({ready})</button>
          )}
        </div>
      )}
    </GamePanel>
  );
}
