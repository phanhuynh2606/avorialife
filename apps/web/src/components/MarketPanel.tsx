"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ApiRoutes } from "@avoria/contracts";
import { getGameDayKey, POIS, POI_SERVICE } from "@avoria/game-config";
import { api } from "../lib/api";
import { Icon } from "./icons";
import { exactItemIcon, ItemIcon } from "./ItemIcon";
import { AlertDialog, GamePanel } from "./ui";
import { usePurchaseConfirmation } from "../hooks/use-purchase-confirmation";
import { usePanelAction } from "../hooks/use-panel-action";
import { GameSelect } from "./GameSelect";
import { selectMarketStalls, type GameBridge } from "@avoria/game-client/bridge";
import { guildMarketFee } from "@avoria/domain";
import styles from "./MarketPanel.module.css";

interface Listing {
  id: string;
  itemCode: string;
  itemName: string;
  itemType: string;
  quantity: number;
  unitPrice: number;
  npcPrice: number;
  seller: { username: string; displayName: string };
}
interface NpcItem {
  code: string;
  name: string;
  price: number;
  perPlayer: number;
  bought: number;
}
interface BagItem {
  code: string;
  name: string;
  quantity: number;
  type: string;
  isTradeable: boolean;
  sellPriceGold: string;
}
interface Mine {
  level: number;
  unlockLevel: number;
  stalls: number;
  listings: Listing[];
  floorRatio: number;
  ceilRatio: number;
  feeRatio: number;
  discountBps: number;
  maxQuantity: number;
  itemTypes: string[];
}
interface MarketPanelProps {
  onClose: () => void;
  onChanged: () => void;
  embedded?: boolean;
  target?: string;
}

const MARKET_NPC = POIS.find((poi) => poi.services?.includes(POI_SERVICE.MARKET))?.npc;
const base = ApiRoutes.MARKET.BASE;
const types: Record<string, string> = { CROP: "Nông sản", FOOD: "Đồ ăn", MATERIAL: "Vật liệu" };
const greetings = ["Ghé xem giỏ hàng mới của bác nào!", "Chọn món ngon mang về nhé!", "Hôm nay cháu nấu món gì?"];
const getListings = () => api<Listing[]>(base);
const getNpc = () => api<NpcItem[]>(`${base}/npc`);

export function watchMarket(bridge: GameBridge, signal: AbortSignal) {
  if (signal.aborted) return;
  async function refresh() {
    const [rows, npc] = await Promise.all([getListings(), getNpc()]);
    if (signal.aborted) return;
    const stalls = selectMarketStalls(rows).map(({ listing: r, goods }) => ({
      id: r.id,
      goods: goods.map((item) => ({ ...item, icon: exactItemIcon(item.code) })),
      label: (
        <>
          <ItemIcon code={r.itemCode} size={36} />
          <span className={styles.sign}>
            {r.seller.displayName}
            <br />
            {r.itemName} · {r.unitPrice} Xu
          </span>
        </>
      ),
    }));
    bridge.send({
      type: "marketStalls",
      stalls,
      counterGoods: npc.map(({ code, name, perPlayer, bought }) => ({
        code, name, quantity: Math.max(0, perPlayer - bought), icon: exactItemIcon(code),
      })),
      counter: (
        <span className="sr-prompt">
          {npc.map((i) => (
            <ItemIcon key={i.code} code={i.code} size={32} />
          ))}
        </span>
      ),
    });
  }
  let pending = false;
  const poll = () => {
    if (pending) return;
    pending = true;
    void refresh().catch(() => undefined).finally(() => { pending = false; });
  };
  poll();
  const timer = window.setInterval(poll, 30000);
  signal.addEventListener("abort", () => window.clearInterval(timer), { once: true });
}

function Buy({
  max,
  price,
  disabled,
  buy,
}: {
  max: number;
  price: number;
  disabled: boolean;
  buy: (amount: number) => void;
}) {
  const [amount, setAmount] = useState(1);
  if (max < 1) return <small>Đã mua đủ hôm nay</small>;
  const count = Math.min(max, amount);
  return (
    <div className={styles.actions}>
      <input
        aria-label="Số lượng mua"
        type="number"
        min={1}
        max={max}
        value={count || ""}
        onChange={(e) => setAmount(Math.min(max, Math.max(0, Math.floor(Number(e.target.value)))))}
      />
      <button className="gpn-btn sm" disabled={disabled || !count} onClick={() => buy(count)}>
        Mua · {count * price} Xu
      </button>
    </div>
  );
}

export function MarketPanel({ onClose, onChanged, embedded = false, target }: MarketPanelProps) {
  const [listings, setListings] = useState<Listing[] | null>(null);
  const [mine, setMine] = useState<Mine | null>(null);
  const [npc, setNpc] = useState<NpcItem[]>([]);
  const [bag, setBag] = useState<BagItem[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [tab, setTab] = useState(target === "mine" || target === "npc" ? target : "browse");
  const [focus, setFocus] = useState(tab === "browse" ? target : undefined);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [order, setOrder] = useState("asc");
  const [code, setCode] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [price, setPrice] = useState(0);
  const load = useCallback(async () => {
    try {
      const [a, b, c, inventory] = await Promise.all([
        getListings(),
        api<Mine>(`${base}/mine`),
        getNpc(),
        api<{ bag: { items: BagItem[] } }>("v1/inventory"),
      ]);
      // Máy chủ cũ chỉ trả số sạp và tin bán, chưa có quy tắc giao dịch.
      if (!Array.isArray(b.itemTypes)) {
        setLoadError(true);
        return;
      }
      const goods = new Map<string, BagItem>();
      for (const it of inventory.bag.items) {
        if (it.isTradeable && Number(it.sellPriceGold) > 0 && b.itemTypes.includes(it.type))
          goods.set(it.code, { ...it, quantity: it.quantity + (goods.get(it.code)?.quantity ?? 0) });
      }
      setListings(a);
      setMine(b);
      setNpc(c);
      setBag([...goods.values()]);
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const { busy, error, act } = usePanelAction(load, onChanged);
  const purchase = usePurchaseConfirmation();
  const selected = bag.find((i) => i.code === code);
  const npcPrice = Number(selected?.sellPriceGold ?? 0);
  const floor = Math.ceil(npcPrice * (mine?.floorRatio ?? 0));
  const ceil = Math.ceil(npcPrice * (mine?.ceilRatio ?? 0));
  const total = quantity * price;
  const fee =
    mine && Number.isSafeInteger(total) && total > 0
      ? Number(
          mine.discountBps
            ? guildMarketFee(BigInt(total), mine.feeRatio, mine.discountBps)
            : Math.ceil(total * mine.feeRatio),
        )
      : 0;
  const locked = !!mine && mine.level < mine.unlockLevel;
  const rows = (listings ?? []).filter(
    (r) =>
      (!focus || r.id === focus) &&
      (!category || category === r.itemType) &&
      `${r.itemName} ${r.seller.displayName}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  if (order === "desc") rows.reverse();
  if (order === "name") rows.sort((a, b) => a.itemName.localeCompare(b.itemName, "vi"));
  const confirmation = purchase.dialog && <AlertDialog {...purchase.dialog} embedded={embedded} />;
  if (embedded && confirmation) return confirmation;
  return (
    <>
      <GamePanel
        embedded={embedded}
        suspended={!!purchase.dialog}
        title="Chợ trời"
        icon={<Icon.market />}
        onClose={onClose}
        tabs={[
          { id: "browse", label: "Chợ" },
          { id: "mine", label: "Quầy của tôi" },
          { id: "npc", label: "Bác Ba" },
        ]}
        tab={tab}
        onTab={setTab}
      >
        {locked && (
          <div className="gpn-hint">
            Bạn đang ở cấp {mine?.level}. Cứ xem hàng nhé! Từ cấp {mine?.unlockLevel}, ghé Chợ trời để mua và treo bán.
          </div>
        )}
        {loadError && (
          <div className="gpn-err">
            Không tải được chợ.{" "}
            <button className="gpn-btn sm" onClick={() => void load()}>
              Thử lại
            </button>
          </div>
        )}
        {error && <div className="gpn-err">{error}</div>}
        {!listings && !loadError && <div className="gpn-empty">Đang tải…</div>}
        {listings && mine && (
          <div className="gpn-qlist">
            {tab === "browse" && (
              <>
                {focus ? (
                  <button className="gpn-btn sm alt" onClick={() => setFocus(undefined)}>
                    Xem tất cả các sạp
                  </button>
                ) : (
                  listings.length > 0 && (
                    <div className={styles.filters}>
                      <input
                        type="search"
                        aria-label="Tìm món hoặc người bán"
                        placeholder="Tìm món hoặc người bán"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                      <GameSelect
                        label="Loại hàng"
                        value={category}
                        onValueChange={setCategory}
                        options={[
                          { value: "", label: "Mọi loại" },
                          ...mine.itemTypes.map((value) => ({ value, label: types[value] ?? value })),
                        ]}
                      />
                      <GameSelect
                        label="Sắp xếp"
                        value={order}
                        onValueChange={setOrder}
                        options={[
                          { value: "asc", label: "Giá tăng" },
                          { value: "desc", label: "Giá giảm" },
                          { value: "name", label: "Tên A–Z" },
                        ]}
                      />
                    </div>
                  )
                )}
                {!rows.length && (
                  <div className="gpn-empty">
                    {focus
                      ? "Món này đã bán hết hoặc được gỡ."
                      : listings.length
                        ? "Không có kết quả. Thử đổi từ khóa hoặc loại hàng."
                        : "Chưa ai treo hàng. Ghé quầy Bác Ba xem hàng hôm nay nhé!"}
                    <div>
                      <button className="gpn-btn sm alt" onClick={() => setTab("npc")}>
                        Ghé Bác Ba
                      </button>
                    </div>
                  </div>
                )}
                {rows.map((r) => (
                  <div className={`gpn-fcard ${styles.card}`} key={r.id}>
                    <ItemIcon code={r.itemCode} size={36} />
                    <div className="gpn-finfo">
                      <strong>
                        {r.itemName} · {r.unitPrice} Xu/món
                      </strong>
                      <small>
                        {r.seller.displayName} · Còn {r.quantity}
                      </small>
                      <small>
                        {r.unitPrice === r.npcPrice ? "Bằng" : r.unitPrice < r.npcPrice ? "Rẻ hơn" : "Đắt hơn"} giá NPC
                        thu mua ({r.npcPrice} Xu)
                      </small>
                    </div>
                    {!locked && (
                      <Buy
                        max={r.quantity}
                        price={r.unitPrice}
                        disabled={busy}
                        buy={(n) =>
                          purchase.request(
                            `${n} × ${r.itemName}`,
                            r.unitPrice * n,
                            false,
                            () => void act(`${base}/listings/${r.id}/buy`, { quantity: n }),
                          )
                        }
                      />
                    )}
                  </div>
                ))}
              </>
            )}
            {tab === "mine" && (
              <>
                <div className="gpn-hint">
                  Quầy đang dùng {mine.listings.length}/{mine.stalls} · Bán được hàng sẽ có thư báo.
                </div>
                {!locked &&
                  (bag.length ? (
                    <form
                      className={styles.filters}
                      onSubmit={(event) => {
                        event.preventDefault();
                        if (selected) void act(`${base}/listings`, { itemCode: code, quantity, unitPrice: price });
                      }}
                    >
                      <GameSelect
                        label="Vật phẩm"
                        value={selected ? code : ""}
                        required
                        onValueChange={(value) => {
                          setCode(value);
                          setQuantity(1);
                          setPrice(
                            Math.ceil(Number(bag.find((i) => i.code === value)?.sellPriceGold ?? 0) * mine.floorRatio),
                          );
                        }}
                        options={[
                          { value: "", label: "Chọn món trong túi…" },
                          ...bag.map((i) => ({ value: i.code, label: `${i.name} (có ${i.quantity})` })),
                        ]}
                      />
                      {selected && (
                        <>
                          <label>
                            Số lượng
                            <input
                              type="number"
                              min={1}
                              required
                              max={Math.min(mine.maxQuantity, selected.quantity)}
                              value={quantity || ""}
                              onChange={(e) => setQuantity(Number(e.target.value))}
                            />
                          </label>
                          <label>
                            Xu/món
                            <input
                              type="number"
                              required
                              min={floor}
                              max={ceil}
                              value={price || ""}
                              onChange={(e) => setPrice(Number(e.target.value))}
                            />
                          </label>
                          <small>
                            NPC thu {npcPrice} Xu · Gợi ý {floor} Xu · Sàn {floor} – trần {ceil} Xu
                          </small>
                          <small>
                            Bán một lượt nhận {total - fee} Xu (phí {fee} Xu). Mua lẻ tính phí từng lượt.
                          </small>
                          <button className="gpn-btn sm" disabled={busy || mine.listings.length >= mine.stalls}>
                            Treo bán
                          </button>
                        </>
                      )}
                    </form>
                  ) : (
                    <div className="gpn-empty">Túi chưa có món bán được. Hãy thu hoạch nông sản rồi quay lại nhé!</div>
                  ))}
                {mine.listings.map((item) => (
                  <div className="gpn-fcard" key={item.id}>
                    <ItemIcon code={item.itemCode} size={32} />
                    <div className="gpn-finfo">
                      <strong>{item.itemName}</strong>
                      <small>
                        {item.quantity} món · {item.unitPrice} Xu/món
                      </small>
                    </div>
                    <button
                      className="gpn-btn sm alt"
                      disabled={busy}
                      onClick={() => void act(`${base}/listings/${item.id}/cancel`)}
                    >
                      Hủy quầy
                    </button>
                  </div>
                ))}
              </>
            )}
            {tab === "npc" && (
              <>
                <div className="gpn-fcard gpn-market-npc">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {MARKET_NPC && <img className="npc-portrait" src={`/icons/npc/${MARKET_NPC}.webp`} alt="" />}
                  <div className="gpn-finfo">
                    <strong>{greetings[Math.floor(Date.parse(getGameDayKey()) / 86400000) % greetings.length]}</strong>
                    <small>Hàng mới lúc 0 giờ mỗi ngày.</small>
                  </div>
                </div>
                {npc.map((item, i) => (
                  <div className={`gpn-fcard ${styles.card}`} key={item.code}>
                    <ItemIcon code={item.code} size={36} />
                    <div className="gpn-finfo">
                      {i === 0 && <b className={styles.deal}>Hời hôm nay · Giá thấp nhất quầy</b>}
                      <strong>
                        {item.name} · {item.price} Xu/món
                      </strong>
                      <small>
                        Đã mua {item.bought}/{item.perPlayer}
                      </small>
                    </div>
                    {!locked && (
                      <Buy
                        max={item.perPlayer - item.bought}
                        price={item.price}
                        disabled={busy}
                        buy={(n) =>
                          purchase.request(
                            `${n} × ${item.name}`,
                            item.price * n,
                            false,
                            () => void act(`${base}/npc/buy`, { itemCode: item.code, quantity: n }),
                          )
                        }
                      />
                    )}
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </GamePanel>
      {confirmation}
    </>
  );
}
