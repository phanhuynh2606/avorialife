"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ApiRoutes } from "@avoria/contracts";
import { POIS, POI_SERVICE } from "@avoria/game-config";
import { api } from "../lib/api";
import { Icon } from "./icons";
import { ItemIcon } from "./ItemIcon";
import { AlertDialog, GamePanel } from "./ui";
import { usePurchaseConfirmation } from "../hooks/use-purchase-confirmation";
import { usePanelAction } from "../hooks/use-panel-action";
import { GameSelect } from "./GameSelect";

interface Listing { id: string; itemCode: string; itemName: string; quantity: number; unitPrice: number; seller?: { displayName: string } }
interface NpcItem { code: string; name: string; price: number; perPlayer: number; bought: number }
interface MarketPanelProps { onClose: () => void; onChanged: () => void; embedded?: boolean }

const MARKET_NPC = POIS.find((poi) => poi.services?.includes(POI_SERVICE.MARKET))?.npc;

export function MarketPanel({ onClose, onChanged, embedded = false }: MarketPanelProps) {
  const [listings, setListings] = useState<Listing[] | null>(null);
  const [mine, setMine] = useState<{ stalls: number; listings: Listing[] } | null>(null);
  const [npc, setNpc] = useState<NpcItem[]>([]);
  // Chọn đồ treo bán từ túi thay vì gõ mã vật phẩm
  const [bag, setBag] = useState<{ code: string; name: string; quantity: number }[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [tab, setTab] = useState("browse");
  const [code, setCode] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [price, setPrice] = useState(1);
  const base = ApiRoutes.MARKET.BASE;
  const load = useCallback(async () => {
    try {
      const [a, b, c] = await Promise.all([api<Listing[]>(base), api<{ stalls: number; listings: Listing[] }>(`${base}/mine`), api<NpcItem[]>(`${base}/npc`)]);
      setListings(a); setMine(b); setNpc(c); setLoadError(false);
      api<{ bag: { items: { code: string; name: string; quantity: number }[] } }>("v1/inventory").then((r) => setBag(r.bag.items.filter((it) => it.quantity > 0))).catch(() => undefined);
    } catch (e) { setLoadError(true); throw e; }
  }, [base]);
  useEffect(() => { void load().catch(() => undefined); }, [load]);
  const { busy, error, act } = usePanelAction(load, onChanged);
  const purchase = usePurchaseConfirmation();
  const hasSelectedItem = bag.some((item) => item.code === code);
  const confirmation = purchase.dialog && <AlertDialog {...purchase.dialog} embedded={embedded} />;
  if (embedded && confirmation) return confirmation;
  return <>
  <GamePanel embedded={embedded} suspended={!!purchase.dialog} title="Chợ trời" icon={<Icon.market />} onClose={onClose} tabs={[{ id: "browse", label: "Chợ" }, { id: "mine", label: "Quầy của tôi" }, { id: "npc", label: "Bác Ba" }]} tab={tab} onTab={setTab}>
    {tab === "npc" && MARKET_NPC && (
      <div className="gpn-fcard gpn-market-npc">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="npc-portrait" src={`/icons/npc/${MARKET_NPC}.webp`} alt=""
          onError={({ currentTarget }) => { currentTarget.style.visibility = "hidden"; }} />
        <strong>Bác Ba</strong>
      </div>
    )}
    {loadError && <div className="gpn-err">Không tải được chợ. <button className="gpn-btn sm" onClick={() => void load().catch(() => undefined)}>Thử lại</button></div>}
    {error && <div className="gpn-err">{error}</div>}
    {!listings && !loadError && <div className="gpn-empty">Đang tải…</div>}
    {listings && <div className="gpn-qlist">
      {tab === "browse" && (listings.length ? listings.map((item) => <div className="gpn-fcard" key={item.id}><ItemIcon code={item.itemCode} size={32} /><div className="gpn-finfo"><strong>{item.itemName}</strong><small>{item.seller?.displayName} · {item.quantity} món · {item.unitPrice} Xu/món</small></div><button className="gpn-btn sm" disabled={busy} onClick={() => purchase.request(item.itemName, item.unitPrice, false, () => void act(`${base}/listings/${item.id}/buy`, { quantity: 1 }))}>Mua 1</button></div>) : <div className="gpn-empty">Chợ chưa có hàng.</div>)}
      {tab === "mine" && <>
        <div className="gpn-hint">Quầy: {mine?.listings.length ?? 0}/{mine?.stalls ?? 0}</div>
        <form className="gpn-gc-form" onSubmit={(event) => {
          event.preventDefault();
          if (hasSelectedItem) void act(`${base}/listings`, { itemCode: code.trim(), quantity, unitPrice: price });
        }}>
          <GameSelect
            label="Vật phẩm"
            value={hasSelectedItem ? code : ""}
            onValueChange={setCode}
            required
            options={[
              { value: "", label: "Chọn vật phẩm trong túi…" },
              ...bag.map((it) => ({ value: it.code, label: `${it.name} (có ${it.quantity})` })),
            ]}
          />
          <input aria-label="Số lượng" type="number" min={1} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} />
          <input aria-label="Giá mỗi món" type="number" min={1} value={price} onChange={(e) => setPrice(Number(e.target.value))} />
          <button className="gpn-btn sm" disabled={busy || !hasSelectedItem}>Treo bán</button>
        </form>
        {mine?.listings.map((item) => (
          <div className="gpn-fcard" key={item.id}>
            <ItemIcon code={item.itemCode} size={32} />
            <div className="gpn-finfo">
              <strong>{item.itemName}</strong>
              <small>{item.quantity} món · {item.unitPrice} Xu/món</small>
            </div>
            <button className="gpn-btn sm alt" disabled={busy} onClick={() => void act(`${base}/listings/${item.id}/cancel`)}>Hủy quầy</button>
          </div>
        ))}
      </>}
      {tab === "npc" && npc.map((item) => <div className="gpn-fcard" key={item.code}><ItemIcon code={item.code} size={32} /><div className="gpn-finfo"><strong>{item.name}</strong><small>{item.price} Xu · Đã mua {item.bought}/{item.perPlayer}</small></div><button className="gpn-btn sm" disabled={busy || item.bought >= item.perPlayer} onClick={() => purchase.request(item.name, item.price, false, () => void act(`${base}/npc/buy`, { itemCode: item.code, quantity: 1 }))}>Mua 1</button></div>)}
    </div>}
  </GamePanel>
  {confirmation}
  </>;
}
