"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { DECOR_CONFIG } from "@avoria/game-config";
import type { DecorView, GameBridge } from "@avoria/game-client";
import type { GardenCollection } from "@avoria/contracts";
import { ItemIcon } from "./ItemIcon";
import { GamePanel } from "./ui";
import { api, ApiError, idempotentApi } from "../lib/api";
import { GiPlantSeed } from "./icons";
import type { FarmItem } from "./PlotPanel";

type Edit = { itemCode: string; rot: number; id?: string } | null;

/** Chế độ trang trí vườn (PD-41): chọn món trong túi → bấm ô lưới để đặt; bấm món đã đặt → dời/xoay/cất. */
export function DecorBar({ bridge, items, onInscription, onChanged, onToast }: {
  bridge: GameBridge;
  items: FarmItem[];
  onInscription: (text: string | null) => void;
  onChanged: () => Promise<void>;
  onToast: (s: string) => void;
}) {
  const [placed, setPlaced] = useState<DecorView[]>([]);
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<Edit>(null);
  const [picked, setPicked] = useState<DecorView | null>(null);
  const [garden, setGarden] = useState<GardenCollection | null>(null);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);

  const show = useCallback((list: DecorView[], e: Edit) => bridge.send({ type: "setDecor", items: list, edit: e }), [bridge]);
  useEffect(() => {
    // không xoá đồ khi gỡ: lúc đi thăm vườn, trang chơi gửi đồ của vườn bạn
    api<DecorView[]>("v1/home/decor").then(setPlaced).catch(() => undefined);
  }, [bridge]);
  useEffect(() => show(placed, open ? edit : null), [placed, edit, open, show]);

  const fail = (e: unknown) => onToast(e instanceof ApiError ? e.message : "Chưa đặt được, thử lại nhé");

  useEffect(
    () =>
      bridge.onEvent(async (ev) => {
        if (!open) return;
        if (ev.type === "decorSelect") {
          setPicked(placed.find((p) => p.id === ev.id) ?? null);
          setEdit(null);
        }
        if (ev.type === "decorPick" && edit && !busy.current) {
          busy.current = true;
          try {
            const list = await api<DecorView[]>("v1/home/decor/place", {
              method: "POST",
              body: JSON.stringify({ id: edit.id, itemCode: edit.itemCode, x: ev.x, z: ev.z, rot: edit.rot }),
            });
            setPlaced(list);
            setEdit(null);
            setPicked(null);
            if (!edit.id) await onChanged();
          } catch (e) { fail(e); }
          busy.current = false;
        }
      }),
    [bridge, open, edit, placed, onChanged],
  );

  useEffect(() => {
    let active = true;
    api<GardenCollection>("v1/home/decor/collection").then(data => {
      if (active) onInscription(data.inscription);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [onInscription]);

  async function collection() {
    try {
      const data = await api<GardenCollection>("v1/home/decor/collection");
      onInscription(data.inscription);
      setText(data.inscription ?? "");
      setError("");
      setGarden(data);
    } catch (e) { fail(e); }
  }

  async function engrave(previous: string | null) {
    setSaving(true);
    setError("");
    try {
      const result = await idempotentApi<{ inscription: string }>("v1/home/decor/plaque", {
        method: "POST",
        body: JSON.stringify({ previous, inscription: text.trim().normalize("NFC") }),
      });
      onInscription(result.inscription);
      setGarden(null);
      onToast("✓ Đã khắc Hoành Phi trước nhà");
      await onChanged().catch(() => onToast("Đã khắc chữ. Hãy tải lại để cập nhật số dư."));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Chưa khắc được, hãy thử lại.");
    } finally { setSaving(false); }
  }

  const stash = async (id: string) => {
    try {
      setPlaced(await api<DecorView[]>("v1/home/decor/remove", { method: "POST", body: JSON.stringify({ id }) }));
      setPicked(null);
      await onChanged();
    } catch (e) { fail(e); }
  };

  const bag = items.filter((i) => DECOR_CONFIG.items[i.code] && i.quantity > 0);
  const close = () => { setOpen(false); setEdit(null); setPicked(null); };

  return (
    <>
    <div className="bb" style={{ left: "calc(var(--safe-left) + 72px)" }}>
      <button type="button" className={`bb-main${open ? " on" : ""}`} onClick={() => (open ? close() : setOpen(true))}>
        <span className="bb-ic"><GiPlantSeed /></span>
        <small>{open ? "Xong" : "Trang trí"}</small>
      </button>
      {open && (
        <div className="bb-list bb-decor">
          {edit && (
            <>
              <span className="bb-btn">Bấm ô sáng để đặt {DECOR_CONFIG.items[edit.itemCode]?.name}</span>
              <button type="button" className="bb-btn" onClick={() => setEdit({ ...edit, rot: (edit.rot + 1) % 4 })}>↻ Xoay</button>
              <button type="button" className="bb-btn" onClick={() => setEdit(null)}>Huỷ</button>
            </>
          )}
          {!edit && picked && (
            <>
              <span className="bb-btn">{DECOR_CONFIG.items[picked.itemCode]?.name}</span>
              <button type="button" className="bb-btn" onClick={() => setEdit({ itemCode: picked.itemCode, rot: picked.rot, id: picked.id })}>✥ Dời</button>
              <button type="button" className="bb-btn" onClick={() => void stash(picked.id)}>Cất vào túi</button>
            </>
          )}
          {!edit && !picked && <button type="button" className="bb-btn" onClick={collection}>Bộ sưu tập & Hoành Phi</button>}
          {!edit && !picked && (bag.length ? bag.map((i) => (
            <button key={i.code} type="button" className="bb-btn" onClick={() => setEdit({ itemCode: i.code, rot: 0 })}>
              <ItemIcon code={i.code} size={32} />
              {DECOR_CONFIG.items[i.code]!.name} ×{i.quantity}
            </button>
          )) : <span className="bb-btn">Mua đồ trang trí ở tiệm Chú Sáu hoặc bấm món đã đặt để dời, cất.</span>)}
        </div>
      )}
    </div>
    {garden && (
      <GamePanel title="Bộ sưu tập vườn" size="sm" icon={<GiPlantSeed />} onClose={() => !saving && setGarden(null)}>
        <div style={{ padding: 16, display: "grid", gap: 12 }}>
          <strong style={{ color: "#ffd45a" }}>Điểm Vườn · {garden.points}/{garden.maxPoints}</strong>
          <small>Mỗi món khác nhau +{DECOR_CONFIG.pointsPerItem} điểm, đủ bộ +{DECOR_CONFIG.pointsPerSet}. Tính cả đồ trong kho và đã đặt.</small>
          {garden.sets.map(set => (
            <div key={set.name}>
              <b>{set.name}</b>
              <div>{set.missing.length ? "Còn thiếu " + set.missing.join(", ") : "Đã đủ bộ"}</div>
            </div>
          ))}
          <form style={{ display: "grid", gap: 10 }} onSubmit={e => { e.preventDefault(); void engrave(garden.inscription); }}>
            <label htmlFor="plaque">Hoành Phi trước nhà · 3–16 ký tự</label>
            <input id="plaque" type="text" value={text} placeholder="Vườn An Nhiên" required minLength={3} maxLength={16}
              disabled={saving} onChange={e => setText(e.target.value)} />
            {error && <span role="alert">{error}</span>}
            <button className="gpn-btn" type="submit" disabled={saving || text.trim().length < 3 || text.trim() === garden.inscription}>
              {garden.inscription ? "Đổi chữ" : "Mua và khắc"} · {garden.costXu} Xu
            </button>
          </form>
        </div>
      </GamePanel>
    )}
    </>
  );
}
