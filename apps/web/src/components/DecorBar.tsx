"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { DECOR_CONFIG } from "@avoria/game-config";
import type { DecorView, GameBridge } from "@avoria/game-client";
import { api, ApiError } from "../lib/api";
import { GiPlantSeed } from "./icons";
import type { FarmItem } from "./PlotPanel";

type Edit = { itemCode: string; rot: number; id?: string } | null;

/** Chế độ trang trí vườn (PD-41): chọn món trong túi → bấm ô lưới để đặt; bấm món đã đặt → dời/xoay/cất. */
export function DecorBar({ bridge, items, onChanged, onToast }: {
  bridge: GameBridge;
  items: FarmItem[];
  onChanged: () => Promise<void>;
  onToast: (s: string) => void;
}) {
  const [placed, setPlaced] = useState<DecorView[]>([]);
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<Edit>(null);
  const [picked, setPicked] = useState<DecorView | null>(null);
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
    <div className="bb" style={{ left: "calc(var(--safe-left) + 72px)" }}>
      <button type="button" className={`bb-main${open ? " on" : ""}`} onClick={() => (open ? close() : setOpen(true))}>
        <span className="bb-ic"><GiPlantSeed /></span>
        <small>{open ? "Xong" : "Trang trí"}</small>
      </button>
      {open && (
        <div className="bb-list">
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
          {!edit && !picked && (bag.length ? bag.map((i) => (
            <button key={i.code} type="button" className="bb-btn" onClick={() => setEdit({ itemCode: i.code, rot: 0 })}>
              {DECOR_CONFIG.items[i.code]!.name} ×{i.quantity}
            </button>
          )) : <span className="bb-btn">Túi chưa có đồ trang trí. Bấm món đã đặt để dời/cất.</span>)}
        </div>
      )}
    </div>
  );
}
