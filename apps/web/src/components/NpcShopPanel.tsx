"use client";

import {
  BuyFeedRequestSchema,
  ShopBuyRequestSchema,
  type BuyFeedRequest,
} from "@avoria/contracts";
import { DECOR_OFFERS, isFishingCatch, POIS, POI_SERVICE } from "@avoria/game-config";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SEASON_NAMES, type SeasonCode } from "@avoria/game-config";
import { GiMeal, GiPlantSeed, GiSparkles } from "./icons";
import { api, idempotentApi, ApiError } from "../lib/api";
import { playSound } from "@avoria/game-client/audio";
import { Icon } from "./icons";
import { ItemIcon } from "./ItemIcon";
import { AlertDialog, DetailBar, GamePanel, ItemCard, PanelLoading } from "./ui";
import { usePurchaseConfirmation } from "../hooks/use-purchase-confirmation";
import { useProgressiveList } from "../hooks/use-progressive-list";

export interface ShopOffer {
  id: string;
  code?: string;
  name: string;
  type?: string;
  price: number;
  currency: "GOLD" | "GEMS";
  unlockLevel: number;
  season?: SeasonCode;
}

export interface FeedOffer {
  code?: string;
  type: BuyFeedRequest["type"];
  name: string;
  bagPriceXu: number;
  portionsPerBag: number;
  unlockLevel: number;
}

export interface CropItem {
  id: string;
  code: string;
  name: string;
  type: string;
  quantity: number;
  sellPriceGold: string;
  isTradeable: boolean;
}

export interface NpcShopMockData {
  items: ShopOffer[];
  feed: FeedOffer[];
  crops: CropItem[];
  bagCounts?: Record<string, number>;
}

interface NpcShopPanelProps {
  embedded?: boolean;
  npc: "sau" | "tin" | "nam";
  season?: SeasonCode;
  level?: number;
  gold: string | null;
  gems?: number;
  onClose: () => void;
  onChanged: () => void;
  /** Cập nhật số dư lạc quan ngay khi bấm Mua/Bán; sau đó onChanged tải lại từ server. */
  onBalancePatch?: (deltaGold: number, deltaGems?: number) => void;
  onToast?: (text: string) => void;
  mockData?: NpcShopMockData;
  initialSale?: { id: string; quantity: number };
  initialCategory?: "seed" | "fert";
}

type Category = "decor" | "seed" | "fert" | "feed";
type Selection =
  | { kind: "item"; item: ShopOffer }
  | { kind: "feed"; item: FeedOffer }
  | { kind: "crop"; item: CropItem };

const canSell = (item: CropItem) =>
  BigInt(item.sellPriceGold) > 0n && (item.isTradeable || isFishingCatch(item.code));

const feedCode = (f: FeedOffer) => f.code || `feed_${f.type.toLowerCase()}`;
const offerCode = (o: ShopOffer) => o.code || o.id;
const isDecorOffer = (o: ShopOffer) => Object.hasOwn(DECOR_OFFERS, offerCode(o));
const isSeedOffer = (o: ShopOffer) => o.type === "SEED" || offerCode(o).startsWith("seed_");

/** Cửa hàng Chú Sáu & Sạp Anh Tín dùng khung GamePanel: giá, cấp mở và số lượng lấy từ API. */
export function NpcShopPanel({
  embedded = false,
  npc,
  level = 1,
  gold,
  gems = 0,
  onClose,
  onChanged,
  onBalancePatch,
  onToast,
  mockData,
  initialSale,
  initialCategory = "seed",
  season,
}: NpcShopPanelProps) {
  const [cat, setCat] = useState<Category>(initialCategory);
  const [offers, setOffers] = useState<ShopOffer[]>(mockData?.items ?? []);
  const [feed, setFeed] = useState<FeedOffer[]>(mockData?.feed ?? []);
  const [crops, setCrops] = useState<CropItem[]>(mockData?.crops ?? []);
  const [bagCounts, setBagCounts] = useState<Record<string, number>>(mockData?.bagCounts ?? {});
  const [selection, setSelection] = useState<Selection | null>(null);
  const [qty, setQty] = useState(1);
  const [loading, setLoading] = useState(!mockData);
  const [busy, setBusy] = useState(false);
  const purchase = usePurchaseConfirmation();
  const pendingSale = useRef(initialSale);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);

  const load = useCallback(async () => {
    if (mockData) return;
    if (npc === "sau") {
      const [shopData, invData] = await Promise.all([
        api<{ items: ShopOffer[]; feed: FeedOffer[] }>("v1/farm-npcs/items"),
        api<{ bag: { items: { code: string; quantity: number }[] } }>("v1/inventory").catch(() => null),
      ]);
      setOffers(shopData.items);
      setFeed(shopData.feed);
      if (invData) {
        const counts: Record<string, number> = {};
        for (const it of invData.bag.items) counts[it.code] = (counts[it.code] ?? 0) + it.quantity;
        setBagCounts(counts);
      }
    } else {
      const data = await api<{ bag: { items: CropItem[] } }>("v1/inventory");
      const saleItems = data.bag.items.filter((item) => isFishingCatch(item.code) || (npc === "tin" && item.type === "CROP"));
      setCrops(saleItems);
      const request = pendingSale.current;
      if (request) {
        pendingSale.current = undefined;
        const item = saleItems.find((crop) => crop.id === request.id && crop.quantity > 0 && canSell(crop));
        if (item) {
          setSelection({ kind: "crop", item });
          setQty(Math.min(request.quantity, item.quantity));
        } else {
          setError("Vật phẩm đã chọn không còn trong túi hoặc không bán được.");
        }
      }
    }
  }, [npc, mockData, season]);

  useEffect(() => {
    if (mockData) return;
    setLoading(true);
    load()
      .catch((cause) =>
        setError(cause instanceof ApiError ? cause.message : "Không tải được cửa hàng."),
      )
      .finally(() => setLoading(false));
  }, [load, mockData]);

  const sortedOffers = useMemo(() => [...offers].sort((a, b) => a.unlockLevel - b.unlockLevel), [offers]);
  const sortedFeed = useMemo(() => [...feed].sort((a, b) => a.unlockLevel - b.unlockLevel), [feed]);
  const seeds = useMemo(() => sortedOffers.filter(isSeedOffer), [sortedOffers]);
  const decor = useMemo(() => sortedOffers.filter(isDecorOffer), [sortedOffers]);
  const ferts = useMemo(() => sortedOffers.filter((o) => !isSeedOffer(o) && !isDecorOffer(o)), [sortedOffers]);
  const categories = useMemo(
    () =>
      [
        { id: "seed" as const, label: "Hạt giống", icon: <GiPlantSeed />, count: seeds.length },
        { id: "fert" as const, label: "Phân bón", icon: <GiSparkles />, count: ferts.length },
        { id: "feed" as const, label: "Thức ăn", icon: <GiMeal />, count: feed.length },
        {
          id: "decor" as const,
          label: "Trang trí",
          icon: decor[0] && <ItemIcon code={offerCode(decor[0])} size={20} />,
          count: decor.length,
        },
      ].filter((c) => c.count > 0),
    [seeds.length, ferts.length, feed.length, decor],
  );

  // Tự chuyển về danh mục đầu tiên nếu danh mục đang chọn trống
  useEffect(() => {
    if (npc === "sau" && categories.length > 0 && !categories.some((c) => c.id === cat)) {
      setCat(categories[0]!.id);
    }
  }, [npc, categories, cat]);

  function choose(next: Selection) {
    setSelection(next);
    setQty(1);
    setError(null);
  }

  async function transact(confirmed = false) {
    if (!selection || busyRef.current) return;
    const maximum =
      selection.kind === "crop"
        ? selection.item.quantity
        : selection.kind === "feed"
          ? BuyFeedRequestSchema.shape.bags.maxValue
          : ShopBuyRequestSchema.shape.quantity.maxValue;
    if (!Number.isSafeInteger(qty) || qty < 1 || (maximum !== null && qty > maximum)) {
      setError(`Số lượng phải là số nguyên từ 1 đến ${maximum}.`);
      return;
    }

    const isSell = selection.kind === "crop";
    const isGems = selection.kind === "item" && selection.item.currency === "GEMS";
    const unitNum =
      selection.kind === "crop"
        ? Number(selection.item.sellPriceGold)
        : selection.kind === "feed"
          ? selection.item.bagPriceXu
          : selection.item.price;
    if (!isSell && !confirmed) {
      purchase.request(`${qty} × ${selection.item.name}`, unitNum * qty, isGems, () => void transact(true));
      return;
    }
    const deltaGold = isGems ? 0 : isSell ? unitNum * qty : -(unitNum * qty);
    const deltaGems = isGems ? -(unitNum * qty) : 0;

    if (mockData) {
      onBalancePatch?.(deltaGold, deltaGems);
      playSound("ui_reward");
      onToast?.(isSell ? `✓ Đã bán ${qty} ${selection.item.name}` : `✓ Đã mua ${qty} ${selection.item.name}`);
      return;
    }

    const path = selection.kind === "item" ? "buy" : selection.kind === "feed" ? "feed/buy" : "sell";
    const body =
      selection.kind === "item"
        ? { offerId: selection.item.id, quantity: qty }
        : selection.kind === "feed"
          ? { type: selection.item.type, bags: qty }
          : { inventoryItemId: selection.item.id, quantity: qty };

    busyRef.current = true;
    setBusy(true);
    setError(null);
    onBalancePatch?.(deltaGold, deltaGems);

    try {
      await idempotentApi(`v1/farm-npcs/${path}`, {
        method: "POST", body: JSON.stringify(body),
      });
      const itemName = selection.item.name;
      setSelection(null);
      playSound("ui_reward");
      onToast?.(isSell ? `✓ Đã bán ${qty} ${itemName}` : `✓ Đã mua ${qty} ${itemName}`);
      onChanged();
      await load().catch(() => {
        setError("Giao dịch đã thành công nhưng chưa tải lại được danh sách.");
      });
    } catch (cause) {
      // Hoàn lại số dư lạc quan nếu server từ chối
      onBalancePatch?.(-deltaGold, -deltaGems);
      setError(cause instanceof ApiError ? cause.message : "Giao dịch chưa hoàn tất, hãy thử lại.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const title = npc === "sau" ? "Cửa hàng Chú Sáu" : npc === "nam" ? "Ông Năm" : "Sạp Anh Tín";
  const goods = npc === "nam" ? "cá" : "nông sản và cá";
  const service = npc === "sau" ? POI_SERVICE.SEED_SHOP : npc === "nam" ? POI_SERVICE.FISHING : POI_SERVICE.BUY_PRODUCE;
  const npcCode = POIS.find((poi) => poi.services?.includes(service))?.npc;
  const maximum =
    selection?.kind === "crop"
      ? selection.item.quantity
      : selection?.kind === "feed"
        ? BuyFeedRequestSchema.shape.bags.maxValue
        : ShopBuyRequestSchema.shape.quantity.maxValue;
  const unitPrice =
    selection?.kind === "crop"
      ? BigInt(selection.item.sellPriceGold)
      : BigInt(
          selection?.kind === "feed"
            ? selection.item.bagPriceXu
            : (selection?.item.price ?? 0),
        );
  const total =
    selection && Number.isSafeInteger(qty) && qty > 0 && (maximum === null || qty <= maximum)
      ? (unitPrice * BigInt(qty)).toLocaleString("vi-VN")
      : null;
  const isGems = selection?.kind === "item" && selection.item.currency === "GEMS";
  const unlockLv = selection && selection.kind !== "crop" ? selection.item.unlockLevel : 1;
  const isLocked = selection !== null && selection.kind !== "crop" && level < unlockLv;

  const currentItems = cat === "seed" ? seeds : cat === "fert" ? ferts : cat === "decor" ? decor : [];
  const itemLimit = useProgressiveList(
    npc !== "sau" ? crops.length : cat === "feed" ? sortedFeed.length : currentItems.length,
    npc !== "sau" ? npc : cat,
  );

  const footer = selection ? (
    <DetailBar
      key={selection.kind === "feed" ? feedCode(selection.item) : selection.item.id}
      icon={
        <ItemIcon
          code={
            selection.kind === "feed"
              ? feedCode(selection.item)
              : selection.kind === "crop"
                ? selection.item.code
                : offerCode(selection.item)
          }
          type={selection.kind === "feed" ? "ANIMAL_FEED" : selection.item.type}
          size={44}
        />
      }
      name={selection.item.name}
      meta={
        selection.kind === "feed"
          ? `${selection.item.bagPriceXu.toLocaleString("vi-VN")} Xu/bao · ${selection.item.portionsPerBag} phần`
          : selection.kind === "crop"
            ? `Có ${selection.item.quantity} · ${unitPrice.toLocaleString("vi-VN")} Xu/món`
            : `${unitPrice.toLocaleString("vi-VN")} ${isGems ? "Ngọc" : "Xu"} · Mở ở Lv ${selection.item.unlockLevel}`
      }
      qty={qty}
      maxQty={maximum}
      onQty={setQty}
      total={
        total ? (
          <>
            {isGems ? <Icon.gem /> : <Icon.coin />} {total}
          </>
        ) : undefined
      }
      actionLabel={busy ? "Đang xử lý…" : isLocked ? `Cần Lv ${unlockLv}` : selection.kind === "crop" ? "Bán" : "Mua"}
      actionDisabled={busy || isLocked}
      onAction={() => void transact()}
    />
  ) : (
    <div className="gpn-foot-hint">
      {npc === "sau" ? "Chọn một món hàng để xem giá và mua." : `Chọn ${goods} trong túi để bán.`}
    </div>
  );

  const confirmation = purchase.dialog && <AlertDialog {...purchase.dialog} embedded={embedded} />;
  if (embedded && confirmation) return confirmation;

  return (
    <>
    <GamePanel embedded={embedded}
      suspended={!!purchase.dialog}
      title={title}
      icon={npcCode ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={npcCode} className="npc-portrait" src={`/icons/npc/${npcCode}.webp?v=2`} alt=""
          onError={({ currentTarget }) => { currentTarget.hidden = true; }} />
      ) : npc === "sau" ? <Icon.shop /> : <Icon.coin />}
      onClose={onClose}
      tabs={npc !== "sau" ? [{ id: "sell", label: `Bán ${goods}`, badge: crops.length }] : undefined}
      tab={npc !== "sau" ? "sell" : undefined}
      footer={footer}
    >
      <div className="gpn-shop">
        <aside className="gpn-shop-side">
          <div className="gpn-wallet">
            <div className="gpn-wallet-lv num">Cấp {level}</div>
            <div className="gpn-wallet-row">
              <Icon.coin />
              <b className="num">{gold === null ? "—" : BigInt(gold).toLocaleString("vi-VN")}</b>
              <span>Xu</span>
            </div>
            <div className="gpn-wallet-row">
              <Icon.gem />
              <b className="num">{gems.toLocaleString("vi-VN")}</b>
              <span>Ngọc</span>
            </div>
          </div>

          {npc === "sau" && categories.length > 0 && (
            <nav className="gpn-cats" aria-label="Danh mục cửa hàng">
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={cat === c.id}
                  onClick={() => {
                    setCat(c.id);
                    setSelection(null);
                  }}
                >
                  <span aria-hidden>{c.icon}</span>
                  <span>{c.label}</span>
                </button>
              ))}
            </nav>
          )}
        </aside>

        <div className="gpn-shop-main">
          {error && (
            <div className="gpn-alert" role="alert">
              {error}
            </div>
          )}

          {loading ? (
            <PanelLoading label="Đang bày hàng lên sạp…" />
          ) : npc !== "sau" ? (
            crops.length === 0 ? (
              <div className="gpn-empty">Trong túi chưa có {goods} nào để bán.</div>
            ) : (
              <div className="gpn-grid">
                {crops.slice(0, itemLimit).map((item) => (
                  <ItemCard
                    key={item.id}
                    icon={<ItemIcon code={item.code} type={item.type} size={46} />}
                    name={item.name}
                    sub={
                      <>
                        <Icon.coin /> {BigInt(item.sellPriceGold).toLocaleString("vi-VN")}
                      </>
                    }
                    count={item.quantity}
                    selected={selection?.kind === "crop" && selection.item.id === item.id}
                    disabled={!canSell(item)}
                    onClick={() => choose({ kind: "crop", item })}
                  />
                ))}
              </div>
            )
          ) : cat === "feed" ? (
            <div className="gpn-grid">
              {sortedFeed.slice(0, itemLimit).map((item) => {
                const code = feedCode(item);
                return (
                  <ItemCard
                    key={item.type}
                    icon={<ItemIcon code={code} type="ANIMAL_FEED" size={46} />}
                    name={item.name}
                    sub={
                      <>
                        <Icon.coin /> {item.bagPriceXu.toLocaleString("vi-VN")}
                      </>
                    }
                    owned={bagCounts[code]}
                    lockedLevel={level < item.unlockLevel ? item.unlockLevel : undefined}
                    selected={selection?.kind === "feed" && selection.item.type === item.type}
                    onClick={() => choose({ kind: "feed", item })}
                  />
                );
              })}
            </div>
          ) : currentItems.length === 0 ? (
            <div className="gpn-empty">Chưa có mặt hàng nào trong mục này.</div>
          ) : (
            <div className="gpn-grid">
              {currentItems.slice(0, itemLimit).map((item) => {
                const code = offerCode(item);
                return (
                  <ItemCard
                    key={item.id}
                    icon={<ItemIcon code={code} type={item.type} size={46} />}
                    name={item.name}
                    sub={
                      <>
                        {item.currency === "GEMS" ? <Icon.gem /> : <Icon.coin />}{" "}
                        {item.price.toLocaleString("vi-VN")}
                        {item.season && <span className="season-badge">Mùa {SEASON_NAMES[item.season]}</span>}
                      </>
                    }
                    owned={bagCounts[code]}
                    lockedLevel={level < item.unlockLevel ? item.unlockLevel : undefined}
                    selected={selection?.kind === "item" && selection.item.id === item.id}
                    onClick={() => choose({ kind: "item", item })}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>
    </GamePanel>
    {!embedded && confirmation}
    </>
  );
}
