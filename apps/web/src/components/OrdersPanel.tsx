"use client";

import { DAY_MS, ORDERS_CONFIG, getGameDayStart } from "@avoria/game-config";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { GiCheckMark, GiCrown, GiCycle, GiTruck } from "./icons";
import { api, idempotentApi, ApiError } from "../lib/api";
import { Icon } from "./icons";
import { ItemIcon } from "./ItemIcon";
import { GamePanel } from "./ui";

export type OrderItemReq = { code: string; name: string; quantity: number };

export type OrderView = {
  slot: number;
  /** Phiên bản đơn (server cấp); gửi kèm khi giao/đổi để không thao tác nhầm đơn đã đổi. */
  version?: string;
  vip: boolean;
  items: OrderItemReq[];
  rewardXu: number;
  xp: number;
  delivered: boolean;
};

export type OrdersBoardData = {
  unlocked: boolean;
  rerollsLeft: number;
  orders: OrderView[];
};

export function countDeliverableOrders(board: OrdersBoardData | null, bagCounts: Record<string, number>): number {
  if (!board?.unlocked) return 0;
  return board.orders.filter(
    (o) => !o.delivered && o.items.every((it) => (bagCounts[it.code] ?? 0) >= it.quantity),
  ).length;
}

function formatCountdown(nowMs: number): string {
  const nextReset = getGameDayStart(new Date(nowMs)).getTime() + DAY_MS;
  const sec = Math.max(0, Math.floor((nextReset - nowMs) / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

interface OrdersPanelProps {
  embedded?: boolean;
  level: number;
  onClose: () => void;
  onChanged: () => void;
  onBalancePatch?: (deltaGold: number) => void;
  onToast?: (text: string) => void;
  mockData?: { board: OrdersBoardData; bagCounts: Record<string, number> };
}

/** Bảng Đơn hàng theo khung GamePanel: lưới đơn thường/VIP, có/cần, thưởng Xu/XP, đếm ngược reset & Giao/Đổi đơn. */
export function OrdersPanel({ embedded = false, level, onClose, onChanged, onBalancePatch, onToast, mockData }: OrdersPanelProps) {
  const [board, setBoard] = useState<OrdersBoardData | null>(mockData?.board ?? null);
  const [bagCounts, setBagCounts] = useState<Record<string, number>>(mockData?.bagCounts ?? {});
  const [now, setNow] = useState(() => Date.now());
  const [loading, setLoading] = useState(!mockData);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const load = useCallback(async () => {
    if (mockData) return;
    const [boardRes, invRes] = await Promise.all([
      api<OrdersBoardData>("v1/orders"),
      api<{ bag: { items: { code: string; quantity: number }[] } }>("v1/inventory"),
    ]);
    const counts: Record<string, number> = {};
    for (const it of invRes.bag.items) counts[it.code] = (counts[it.code] ?? 0) + it.quantity;
    setBoard(boardRes);
    setBagCounts(counts);
  }, [mockData]);

  useEffect(() => {
    if (mockData) return;
    setLoading(true);
    load()
      .catch((e) => setError(e instanceof ApiError ? e.message : "Không tải được bảng đơn hàng."))
      .finally(() => setLoading(false));
  }, [load, mockData]);

  async function deliver(order: OrderView) {
    if (order.delivered || busyRef.current) return;
    if (mockData) {
      setBoard((prev) =>
        prev ? { ...prev, orders: prev.orders.map((o) => (o.slot === order.slot ? { ...o, delivered: true } : o)) } : prev,
      );
      onBalancePatch?.(order.rewardXu);
      onToast?.(`✓ Đã giao đơn +${order.rewardXu} Xu`);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    onBalancePatch?.(order.rewardXu);
    try {
      await idempotentApi("v1/orders/deliver", {
        method: "POST", body: JSON.stringify({ slot: order.slot, version: order.version }),
      });
    } catch (e) {
      // chỉ hoàn số dư lạc quan khi chính lệnh giao thất bại
      onBalancePatch?.(-order.rewardXu);
      setError(e instanceof ApiError ? e.message : "Không giao được đơn này.");
      await reloadAfter(e);
      return;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
    onToast?.(`✓ Đã giao đơn +${order.rewardXu} Xu · +${order.xp} XP`);
    onChanged();
    await load().catch(() => setError("Đã giao đơn nhưng chưa tải lại được bảng, mở lại bảng nhé."));
  }

  // Đơn vừa đổi ở tab khác / qua ngày: tải lại để thẻ hiện đúng đơn mới
  async function reloadAfter(e: unknown) {
    if (e instanceof ApiError && e.status === 409) await load().catch(() => undefined);
  }

  async function reroll(order: OrderView) {
    if (order.delivered || !board || board.rerollsLeft <= 0 || busyRef.current) return;
    if (mockData) {
      onToast?.(`Đã đổi đơn #${order.slot + 1}`);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await idempotentApi("v1/orders/reroll", {
        method: "POST", body: JSON.stringify({ slot: order.slot, version: order.version }),
      });
      onToast?.(`✓ Đã đổi đơn #${order.slot + 1}`);
      onChanged();
      await load().catch(() => setError("Đã đổi đơn nhưng chưa tải lại được bảng, mở lại bảng nhé."));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Không đổi được đơn này.");
      await reloadAfter(e);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const readyCount = countDeliverableOrders(board, bagCounts);
  const doneCount = board?.orders.filter((o) => o.delivered).length ?? 0;

  return (
    <GamePanel embedded={embedded}
      title="Đơn hàng"
      icon={<Icon.orders />}
      onClose={onClose}
      size="lg"
      footer={
        board?.unlocked ? (
          <div className="gpn-obar num">
            <span>
              Đủ hàng: <b>{readyCount}</b> · Đã giao: <b>{doneCount}/{board.orders.length}</b>
            </span>
            <span>Lượt đổi còn: <b>{board.rerollsLeft}</b></span>
            <span>Thời gian còn lại: <b>{formatCountdown(now)}</b></span>
          </div>
        ) : undefined
      }
    >
      {error && (
        <div className="gpn-err" role="alert">
          {error}
        </div>
      )}
      {loading && <div className="gpn-empty">Đang tải đơn hàng hôm nay…</div>}
      {!loading && board && !board.unlocked && (
        <div className="gpn-empty">
          Bảng đơn hàng mở khóa từ Cấp {ORDERS_CONFIG.unlockLevel} (hiện tại: Cấp {level}).
        </div>
      )}
      {!loading && board?.unlocked && (
        <div className="gpn-ogrid">
          {board.orders.map((o) => {
            const canDeliver = !o.delivered && o.items.every((it) => (bagCounts[it.code] ?? 0) >= it.quantity);
            const cls = [
              "gpn-ocard",
              o.vip && "vip",
              canDeliver && "ready",
              o.delivered && "delivered",
            ]
              .filter(Boolean)
              .join(" ");
            return (
              <div key={o.slot} className={cls}>
                <div className="gpn-ohead">
                  <strong>
                    {o.vip ? (
                      <>
                        <GiCrown aria-hidden /> Đơn VIP
                      </>
                    ) : (
                      `Đơn #${o.slot + 1}`
                    )}
                  </strong>
                  <span className="num gpn-otime">Còn {formatCountdown(now)}</span>
                </div>
                <div className="gpn-oitems">
                  {o.items.map((it) => {
                    const have = bagCounts[it.code] ?? 0;
                    const ok = have >= it.quantity;
                    return (
                      <div key={it.code} className="gpn-oitem">
                        <ItemIcon code={it.code} size={32} />
                        <div className="gpn-oitem-meta">
                          <span>{it.name}</span>
                          <b className={`num ${ok ? "ok" : "bad"}`}>
                            {have}/{it.quantity}
                          </b>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="gpn-ofoot">
                  <div className="gpn-qrewards">
                    <span className="gpn-rw coin num">
                      <Icon.coin /> +{o.rewardXu.toLocaleString("vi-VN")}
                    </span>
                    <span className="gpn-rw xp num">
                      <Icon.xp /> +{o.xp} XP
                    </span>
                  </div>
                  {o.delivered ? (
                    <span className="gpn-qbadge claimed">
                      <GiCheckMark aria-hidden /> Đã giao
                    </span>
                  ) : (
                    <div className="gpn-factions">
                      {board.rerollsLeft > 0 && (
                        <button
                          type="button"
                          className="gpn-btn sm alt"
                          disabled={busy}
                          onClick={() => reroll(o)}
                          title={`Đổi đơn khác (còn ${board.rerollsLeft} lượt)`}
                        >
                          <GiCycle aria-hidden /> Đổi
                        </button>
                      )}
                      <button
                        type="button"
                        className="gpn-btn sm"
                        disabled={busy || !canDeliver}
                        onClick={() => deliver(o)}
                      >
                        <GiTruck aria-hidden /> Giao
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </GamePanel>
  );
}
