"use client";

import React, { useCallback, useEffect, useState } from "react";
import { DishProgress } from "./DishProgress";
import { ApiRoutes, type DishMastery } from "@avoria/contracts";
import { FISHING_SPECIES, LIVESTOCK_CONFIG, questItemName } from "@avoria/game-config";
import { api } from "../lib/api";
import { playSound } from "@avoria/game-client/audio";
import { Icon, VehIcon } from "./icons";
import { ItemIcon } from "./ItemIcon";
import { GamePanel } from "./ui";
import { usePanelAction } from "../hooks/use-panel-action";

interface Recipe {
  code: string;
  name: string;
  unlocked: boolean;
  unlockLevel: number;
  cookSeconds: number;
  mastery?: DishMastery;
  sellXu: number;
  xp: number;
  ingredients: { codes: string[]; quantity: number }[];
}
export interface KitchenData {
  unlocked: boolean;
  unlockLevel: number;
  have: Record<string, number>;
  names: Record<string, string>;
  stoves: { stove: number; cooking: { jobId: string; recipeCode: string; startedAt?: string; finishAt: string; ready: boolean } | null }[];
  recipes: Recipe[];
}
interface KitchenPanelProps { embedded?: boolean; onClose: () => void; onChanged: () => void }

const STOVE_IMG = "/icons/food/stove_wood.webp";
const fmtDur = (sec: number) => {
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}g ${String(m).padStart(2, "0")}p` : m ? `${m}p ${String(r).padStart(2, "0")}s` : `${r}s`;
};

/** Bảng Bếp: hàng lò (đếm ngược, thanh tiến độ, nhận món) + lưới món (nguyên liệu có/cần). Server quyết mọi thứ. */
export function KitchenPanel({ embedded = false, onClose, onChanged }: KitchenPanelProps) {
  const [data, setData] = useState<KitchenData | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const load = useCallback(async () => {
    try { setData(await api<KitchenData>(ApiRoutes.KITCHEN.BASE)); setLoadError(false); }
    catch (e) { setLoadError(true); throw e; }
  }, []);
  useEffect(() => { void load().catch(() => undefined); }, [load]);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  const { busy, error, act } = usePanelAction(load, onChanged);

  return <GamePanel embedded={embedded} title="Bếp nấu" icon={<Icon.kitchen />} onClose={onClose}>
    {loadError && <div className="gpn-err">Không tải được bếp. <button className="gpn-btn sm" onClick={() => void load().catch(() => undefined)}>Thử lại</button></div>}
    {error && <div className="gpn-err">{error}</div>}
    {!data && !loadError && <div className="gpn-empty">Đang tải…</div>}
    {data && <KitchenBody data={data} now={now} busy={busy} act={(path, body) => void act(path, body).then((ok) => {
      if (ok && path.endsWith(ApiRoutes.KITCHEN.COOK) && "recipeCode" in body) {
        const recipe = data.recipes.find((r) => r.code === body.recipeCode);
        playSound(/^(canh|súp|cháo|phở|lẩu) | luộc(?: |$)/iu.test(recipe?.name ?? "") ? "cook_boil" : "cook_fry");
      }
      else if (ok && path.endsWith(ApiRoutes.KITCHEN.COLLECT)) playSound("cook_done");
    })} />}
  </GamePanel>;
}

/** Phần thân bảng Bếp theo dữ liệu đã tải (tách riêng để chụp/kiểm thử với dữ liệu mẫu). */
export function KitchenBody({ data, now, busy, act }: { data: KitchenData; now: number; busy: boolean; act: (path: string, body: object) => void }) {
  const K = ApiRoutes.KITCHEN;

  // Một số sản phẩm chỉ có bản ghi vật phẩm sau lần thu hoạch đầu tiên.
  const ingredients = [...FISHING_SPECIES, ...Object.values(LIVESTOCK_CONFIG).flatMap((animal) => [animal.product, animal.meat?.cut, animal.oldMeat])];
  const recipeOf = (code: string) => data.recipes.find((r) => r.code === code);
  const held = (ing: Recipe["ingredients"][number]) => ing.codes.reduce((n, c) => n + (data.have[c] ?? 0), 0);
  const enough = (r: Recipe) => r.ingredients.every((i) => held(i) >= i.quantity);
  const freeStove = data.stoves.some((s) => !s.cooking);
  // Nấu được lên đầu, rồi món đã mở, món khoá xếp theo cấp
  const rank = (r: Recipe) => (!r.unlocked ? 2 : enough(r) ? 0 : 1);
  const recipes = [...data.recipes].sort((a, b) => rank(a) - rank(b) || a.unlockLevel - b.unlockLevel);

  return <>
    {!data.unlocked && <div className="gpn-soon"><img className="big" src={STOVE_IMG} alt="" width={64} height={64} /><b>Bếp chưa mở</b><p>Lên cấp {data.unlockLevel} là nhóm được bếp củi cạnh nhà.</p></div>}
    {data.unlocked && <>
      <div className="kc-stoves">
        {data.stoves.map(({ stove, cooking }) => {
          const r = cooking && recipeOf(cooking.recipeCode);
          const left = cooking ? (Date.parse(cooking.finishAt) - now) / 1000 : 0;
          const ready = !!cooking && left <= 0;
          const duration = cooking?.startedAt
            ? (Date.parse(cooking.finishAt) - Date.parse(cooking.startedAt)) / 1000
            : r?.cookSeconds;
          const pct = duration ? Math.max(0, Math.min(100, 100 - (left / duration) * 100)) : 0;
          return <div key={stove} className={`kc-stove${cooking ? " on" : ""}${ready ? " ready" : ""}`}>
            <img className="kc-fire" src={STOVE_IMG} alt="" width={40} height={40} />
            {cooking ? <>
              <ItemIcon code={cooking.recipeCode} size={44} />
              <div className="kc-sinfo">
                <b>{r?.name ?? cooking.recipeCode}</b>
                <small>{ready ? "Chín rồi, nhận món thôi!" : `Còn ${fmtDur(left)}`}</small>
                <div className="kc-bar"><i style={{ width: `${pct}%` }} /></div>
              </div>
              {ready
                ? <button className="gpn-btn sm" disabled={busy} onClick={() => act(`${K.BASE}/${K.COLLECT}`, { stove, jobId: cooking.jobId })}>Nhận món</button>
                : <button className="gpn-btn sm alt" disabled={busy} title="Huỷ nấu, nhận lại nguyên liệu" onClick={() => act(`${K.BASE}/${K.CANCEL}`, { stove, jobId: cooking.jobId })}>Huỷ</button>}
            </> : <div className="kc-sinfo"><b>Lò {stove + 1} trống</b><small>Chọn món bên dưới để nấu</small></div>}
          </div>;
        })}
        {data.stoves.length === 1 && <div className="kc-stove locked">
          <VehIcon.lock />
          <div className="kc-sinfo"><b>Lò 2</b><small>Mở khi nâng nhà lên cấp 3</small></div>
        </div>}
      </div>
      <div className="kc-grid">
        {recipes.map((r) => {
          const ok = enough(r);
          const why = !r.unlocked ? `Cấp ${r.unlockLevel}` : !ok ? "Thiếu nguyên liệu" : !freeStove ? "Lò đang bận" : null;
          return <div key={r.code} data-tier={r.mastery?.tier} className={`kc-card${!r.unlocked ? " locked" : ""}`}>
            <div className="kc-head">
              <ItemIcon code={r.code} size={48} />
              <div>
                <b>{r.name}</b>
                <small className="kc-meta"><Icon.clock /> {fmtDur(r.cookSeconds)} · <Icon.coin /> {r.sellXu} · <Icon.xp /> {r.xp} XP</small>
                {r.mastery && <DishProgress mastery={r.mastery} />}
              </div>
            </div>
            <ul className="kc-ings">
              {r.ingredients.map((i) => {
                const n = held(i);
                const names = i.codes.map((code) => data.names[code] ?? ingredients.find((item) => item?.code === code)?.name ?? questItemName(code));
                return <li key={i.codes.join("|")} className={n >= i.quantity ? "" : "short"} title={names.join(" hoặc ")}>
                  <ItemIcon code={i.codes[0]!} size={22} />
                  <span>{names.join(" / ")}</span>
                  <em>{n}/{i.quantity}</em>
                </li>;
              })}
            </ul>
            <button className="gpn-btn sm" disabled={busy || !!why} onClick={() => act(`${K.BASE}/${K.COOK}`, { recipeCode: r.code })}>{why ?? "Nấu"}</button>
          </div>;
        })}
      </div>
    </>}
  </>;
}
