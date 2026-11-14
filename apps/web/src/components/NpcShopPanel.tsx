"use client";

import {
  BuyFeedRequestSchema,
  ShopBuyRequestSchema,
  type BuyFeedRequest,
} from "@avoria/contracts";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../lib/api";
import { ItemIcon } from "./ItemIcon";
import { Sheet } from "./ui";

interface ShopOffer {
  id: string;
  name: string;
  price: number;
  currency: "GOLD" | "GEMS";
  unlockLevel: number;
}

interface FeedOffer {
  type: BuyFeedRequest["type"];
  name: string;
  bagPriceXu: number;
  portionsPerBag: number;
  unlockLevel: number;
}

interface CropItem {
  id: string;
  code: string;
  name: string;
  type: string;
  quantity: number;
  sellPriceGold: string;
  isTradeable: boolean;
}

interface NpcShopPanelProps {
  npc: "sau" | "tin";
  gold: string | null;
  onClose: () => void;
  onChanged: () => void;
}

type Selection =
  | { kind: "item"; item: ShopOffer }
  | { kind: "feed"; item: FeedOffer }
  | { kind: "crop"; item: CropItem };

/** Giá và số lượng hiển thị luôn lấy từ API, giao dịch do server xác nhận. */
export function NpcShopPanel({
  npc,
  gold,
  onClose,
  onChanged,
}: NpcShopPanelProps) {
  const [tab, setTab] = useState<"items" | "feed">("items");
  const [offers, setOffers] = useState<ShopOffer[]>([]);
  const [feed, setFeed] = useState<FeedOffer[]>([]);
  const [crops, setCrops] = useState<CropItem[]>([]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [quantity, setQuantity] = useState("1");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const busyRef = useRef(false);

  const load = useCallback(async () => {
    if (npc === "sau") {
      const data = await api<{ items: ShopOffer[]; feed: FeedOffer[] }>(
        "v1/farm-npcs/items",
      );
      setOffers(data.items);
      setFeed(data.feed);
    } else {
      const data = await api<{ bag: { items: CropItem[] } }>("v1/inventory");
      setCrops(data.bag.items.filter((item) => item.type === "CROP"));
    }
  }, [npc]);

  useEffect(() => {
    setLoading(true);
    load()
      .catch((cause) =>
        setError(
          cause instanceof ApiError
            ? cause.message
            : "Không tải được cửa hàng.",
        ),
      )
      .finally(() => setLoading(false));
  }, [load]);

  function choose(next: Selection) {
    setSelection(next);
    setQuantity("1");
    setError(null);
    setMessage(null);
  }

  async function transact(event: React.FormEvent) {
    event.preventDefault();
    if (!selection || busyRef.current) return;
    const amount = Number(quantity);
    const maximum =
      selection.kind === "crop"
        ? selection.item.quantity
        : selection.kind === "feed"
          ? BuyFeedRequestSchema.shape.bags.maxValue
          : ShopBuyRequestSchema.shape.quantity.maxValue;
    if (
      !Number.isSafeInteger(amount) ||
      amount < 1 ||
      (maximum !== null && amount > maximum)
    ) {
      setError(`Số lượng phải là số nguyên từ 1 đến ${maximum}.`);
      return;
    }
    const path =
      selection.kind === "item"
        ? "buy"
        : selection.kind === "feed"
          ? "feed/buy"
          : "sell";
    const body =
      selection.kind === "item"
        ? { offerId: selection.item.id, quantity: amount }
        : selection.kind === "feed"
          ? { type: selection.item.type, bags: amount }
          : { inventoryItemId: selection.item.id, quantity: amount };
    busyRef.current = true;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await api(`v1/farm-npcs/${path}`, {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify(body),
      });
      setSelection(null);
      setMessage(
        selection.kind === "crop" ? "Đã bán nông sản." : "Đã mua thành công.",
      );
      onChanged();
      try {
        await load();
      } catch {
        setOffers([]);
        setFeed([]);
        setCrops([]);
        setError(
          "Giao dịch đã thành công nhưng chưa tải lại được danh sách, hãy mở lại bảng.",
        );
      }
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Giao dịch chưa hoàn tất, hãy thử lại.",
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const title = npc === "sau" ? "Chú Sáu" : "Anh Tín";
  const amount = Number(quantity);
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
    Number.isSafeInteger(amount) &&
    amount > 0 &&
    (maximum === null || amount <= maximum)
      ? (unitPrice * BigInt(amount)).toLocaleString("vi-VN")
      : null;
  const currency =
    selection?.kind === "item" && selection.item.currency === "GEMS"
      ? "Lượng"
      : "Xu";
  const list =
    npc === "tin"
      ? crops.map((item) => ({
          key: item.id,
          code: item.code,
          name: item.name,
          detail: `${BigInt(item.sellPriceGold).toLocaleString("vi-VN")} Xu / món · Có ${item.quantity}`,
          disabled: !item.isTradeable || BigInt(item.sellPriceGold) <= 0n,
          select: { kind: "crop", item } as Selection,
        }))
      : tab === "items"
        ? offers.map((item) => ({
            key: item.id,
            // id suất bán của shop là mã vật phẩm (seed_*, fert_*…) → dùng luôn làm mã icon
            code: item.id,
            name: item.name,
            detail: `${item.price.toLocaleString("vi-VN")} ${item.currency === "GOLD" ? "Xu" : "Lượng"} · Cấp ${item.unlockLevel}`,
            disabled: false,
            select: { kind: "item", item } as Selection,
          }))
        : feed.map((item) => ({
            key: item.type,
            code: "",
            name: item.name,
            detail: `${item.bagPriceXu.toLocaleString("vi-VN")} Xu / bao · ${item.portionsPerBag} phần · Cấp ${item.unlockLevel}`,
            disabled: false,
            select: { kind: "feed", item } as Selection,
          }));

  return (
    <Sheet title={title} onClose={onClose}>
      <p>
        {npc === "sau"
          ? "Chú Sáu: Cần giống gì cứ lấy, giá như ngoài chợ nhé!"
          : "Anh Tín: Có nông sản thì mang qua, anh thu mua nhé!"}
      </p>
      <p>
        <strong>
          Xu hiện có:{" "}
          {gold === null ? "—" : BigInt(gold).toLocaleString("vi-VN")}
        </strong>
      </p>
      {npc === "sau" && (
        <div className="lg-seg" role="group" aria-label="Loại hàng">
          <button
            type="button"
            style={{ minHeight: 44 }}
            disabled={busy}
            aria-pressed={tab === "items"}
            onClick={() => {
              setTab("items");
              setSelection(null);
            }}
          >
            Hạt giống & phân
          </button>
          <button
            type="button"
            style={{ minHeight: 44 }}
            disabled={busy}
            aria-pressed={tab === "feed"}
            onClick={() => {
              setTab("feed");
              setSelection(null);
            }}
          >
            Thức ăn chăn nuôi
          </button>
        </div>
      )}
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {loading ? (
        <p>Đang tải danh sách…</p>
      ) : list.length === 0 ? (
        <p>Chưa có mặt hàng nào.</p>
      ) : (
        <ul
          style={{
            listStyle: "none",
            margin: "12px 0",
            padding: 0,
            display: "grid",
            gap: 8,
          }}
        >
          {list.map((entry) => (
            <li
              key={entry.key}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                padding: "8px 10px",
                borderRadius: 16,
                background: "rgba(255,255,255,0.6)",
              }}
            >
              <ItemIcon code={entry.code} type={npc === "tin" ? "CROP" : entry.code ? undefined : "ANIMAL_FEED"} size={38} />
              <div style={{ flex: 1 }}>
                <strong>{entry.name}</strong>
                <div style={{ color: "var(--text-dim)", fontSize: 13 }}>
                  {entry.detail}
                  {entry.disabled ? " · Không thể bán" : ""}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                style={{ minHeight: 44 }}
                disabled={busy || entry.disabled}
                aria-pressed={
                  selection?.kind === entry.select.kind &&
                  selection?.item === entry.select.item
                }
                onClick={() => choose(entry.select)}
              >
                Chọn
              </button>
            </li>
          ))}
        </ul>
      )}
      {selection && (
        <form onSubmit={transact} style={{ display: "grid", gap: 10 }}>
          <strong>{selection.item.name}</strong>
          <label className="field">
            {selection.kind === "feed" ? "Số bao" : "Số lượng"}
            <input
              type="number"
              min={1}
              max={maximum ?? undefined}
              step={1}
              inputMode="numeric"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              disabled={busy}
            />
          </label>
          {total !== null && (
            <p>
              Tổng cộng:{" "}
              <strong>
                {total} {currency}
              </strong>
            </p>
          )}
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Đang xử lý…" : selection.kind === "crop" ? "Bán" : "Mua"}
          </button>
        </form>
      )}
    </Sheet>
  );
}
