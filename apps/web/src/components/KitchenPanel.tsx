"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ApiRoutes } from "@avoria/contracts";
import { api } from "../lib/api";
import { Icon } from "./icons";
import { ItemIcon } from "./ItemIcon";
import { GamePanel } from "./ui";
import { usePanelAction } from "./usePanelAction";

interface KitchenData {
  unlocked: boolean;
  stoves: { stove: number; cooking: { recipeCode: string; finishAt: string; ready: boolean } | null }[];
  recipes: { code: string; name: string; unlocked: boolean; unlockLevel: number; cookSeconds: number; ingredients: { codes: string[]; quantity: number }[] }[];
}
interface KitchenPanelProps { onClose: () => void; onChanged: () => void }

export function KitchenPanel({ onClose, onChanged }: KitchenPanelProps) {
  const [data, setData] = useState<KitchenData | null>(null);
  const [loadError, setLoadError] = useState(false);
  const load = useCallback(async () => {
    try { setData(await api<KitchenData>(ApiRoutes.KITCHEN.BASE)); setLoadError(false); }
    catch (e) { setLoadError(true); throw e; }
  }, []);
  useEffect(() => { void load().catch(() => undefined); }, [load]);
  const { busy, error, act } = usePanelAction(load, onChanged);
  return <GamePanel title="Bếp nấu" icon={<Icon.kitchen />} onClose={onClose}>
    {loadError && <div className="gpn-err">Không tải được bếp. <button className="gpn-btn sm" onClick={() => void load().catch(() => undefined)}>Thử lại</button></div>}
    {error && <div className="gpn-err">{error}</div>}
    {!data && !loadError && <div className="gpn-empty">Đang tải…</div>}
    {data && <div className="gpn-qlist">
      {!data.unlocked && <div className="gpn-hint">Bếp chưa được mở.</div>}
      {data.stoves.map(({ stove, cooking }) => <div className="gpn-fcard" key={stove}>
        <span>Lò {stove + 1}: {cooking ? `${data.recipes.find((r) => r.code === cooking.recipeCode)?.name ?? cooking.recipeCode} · ${cooking.ready ? "Xong" : "Xong lúc"} ${new Date(cooking.finishAt).toLocaleString("vi-VN")}` : "Trống"}</span>
        {cooking && <><button className="gpn-btn sm" disabled={busy} onClick={() => void act(`${ApiRoutes.KITCHEN.BASE}/${ApiRoutes.KITCHEN.COLLECT}`, { stove })}>Nhận món</button><button className="gpn-btn sm alt" disabled={busy} onClick={() => void act(`${ApiRoutes.KITCHEN.BASE}/${ApiRoutes.KITCHEN.CANCEL}`, { stove })}>Hủy</button></>}
      </div>)}
      {[...data.recipes].sort((a, b) => a.unlockLevel - b.unlockLevel).map((recipe) => <div className="gpn-fcard" key={recipe.code}>
        <ItemIcon code={recipe.code} size={32} /><div className="gpn-finfo"><strong>{recipe.name}</strong><small>Cấp {recipe.unlockLevel} · {recipe.cookSeconds} giây · {recipe.ingredients.map((i) => `${i.quantity} ${i.codes.join(" / ")}`).join(", ")}</small></div>
        <button className="gpn-btn sm" disabled={busy || !data.unlocked || !recipe.unlocked} onClick={() => void act(`${ApiRoutes.KITCHEN.BASE}/${ApiRoutes.KITCHEN.COOK}`, { recipeCode: recipe.code })}>Nấu</button>
      </div>)}
    </div>}
  </GamePanel>;
}
