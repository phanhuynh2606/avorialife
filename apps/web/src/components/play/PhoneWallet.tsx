"use client";

import {
  WALLET_LEDGER_DIRECTION,
  WalletLedgerPageSchema,
  WalletRoutes,
  type WalletLedgerPage,
  type WalletLedgerDirection,
} from "@avoria/contracts";
import { DAY_MS, getGameDayKey } from "@avoria/game-config";
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import type { Profile } from "../Hud";
import { Segmented } from "../ui";

const CURRENCIES = [
  { key: "gold", label: "Xu", icon: "/icons/currency/currency_gold_coin.webp" },
  { key: "gems", label: "Ngọc", icon: "/icons/currency/currency_diamond.webp" },
  { key: "tickets", label: "Phiếu", icon: "/icons/status/ticket.webp" },
] as const;
const TIME_ZONE = "Asia/Ho_Chi_Minh";
const TIME_FORMAT = new Intl.DateTimeFormat("vi-VN", {
  timeStyle: "short",
  timeZone: TIME_ZONE,
});
const NUMBER_FORMAT = new Intl.NumberFormat("vi-VN");
const LEDGER_PATH = `${WalletRoutes.BASE}/${WalletRoutes.LEDGER}`;
const DIRECTION_LABELS = {
  [WALLET_LEDGER_DIRECTION.ALL]: "Tất cả",
  [WALLET_LEDGER_DIRECTION.IN]: "Vào",
  [WALLET_LEDGER_DIRECTION.OUT]: "Ra",
};

interface PhoneWalletProps {
  profile: Pick<Profile, "gold" | "gems" | "tickets">;
}

type LedgerItem = WalletLedgerPage["items"][number];

export function PhoneWallet({ profile }: PhoneWalletProps) {
  const [page, setPage] = useState<WalletLedgerPage>();
  const [cursor, setCursor] = useState<string | null>(null);
  const [direction, setDirection] = useState<WalletLedgerDirection>(WALLET_LEDGER_DIRECTION.ALL);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  function changeDirection(next: WalletLedgerDirection) {
    if (next === direction) return;
    setDirection(next);
    setCursor(null);
    setPage(undefined);
    setError(false);
    setLoading(true);
  }

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ direction });
    if (cursor) query.set("cursor", cursor);
    const path = `${LEDGER_PATH}?${query}`;
    void api(path, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        const next = WalletLedgerPageSchema.parse(data);
        setPage((previous) => ({
          ...next,
          items:
            cursor && previous
              ? [...previous.items, ...next.items]
              : next.items,
        }));
        setError(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [cursor, direction, retry]);

  const groups = new Map<string, LedgerItem[]>();
  for (const item of page?.items ?? []) {
    const day = getGameDayKey(new Date(item.createdAt));
    const group = groups.get(day);
    if (group) group.push(item);
    else groups.set(day, [item]);
  }
  const now = Date.now();
  const today = getGameDayKey(new Date(now));
  const yesterday = getGameDayKey(new Date(now - DAY_MS));

  return (
    <>
      <section className="ph-bankcard" aria-label="Số dư">
        <header>
          Ví Xóm Vườn
          <i aria-hidden />
        </header>
        <span>Số dư Xu</span>
        <strong>
          <img src={CURRENCIES[0].icon} alt="" width={26} height={26} />
          {NUMBER_FORMAT.format(BigInt(profile.gold ?? 0))}
        </strong>
        <dl>
          {CURRENCIES.slice(1).map(({ key, label, icon }) => (
            <div key={key}>
              <dt>
                <img src={icon} alt="" width={16} height={16} />
                {label}
              </dt>
              <dd>{NUMBER_FORMAT.format(BigInt(profile[key] ?? 0))}</dd>
            </div>
          ))}
        </dl>
      </section>
      <h3>Lịch sử giao dịch</h3>
      <Segmented label="Lọc giao dịch theo chiều" value={direction} options={Object.values(WALLET_LEDGER_DIRECTION)} labels={DIRECTION_LABELS} onChange={changeDirection} />
      {[...groups].map(([day, items]) => (
        <section key={day} className="ph-wallet-day">
          <h4>
            {day === today ? "Hôm nay" : day === yesterday ? "Hôm qua" : `${day.slice(8)}/${day.slice(5, 7)}`}
          </h4>
          <ul>
            {items.map((item) => {
              const changes = CURRENCIES.map(({ key, label }) => ({
                key,
                label,
                amount: BigInt(item.changes[key]),
              })).filter(({ amount }) => amount !== 0n);
              const income = changes.some(({ amount }) => amount > 0n);
              const expense = changes.some(({ amount }) => amount < 0n);
              return (
                <li key={item.id}>
                  <span aria-hidden className={income && expense ? "" : income ? "in" : "out"}>
                    {income && expense ? "↔" : income ? "↓" : "↑"}
                  </span>
                  <div>
                    <strong>{item.reason}</strong>
                    <time dateTime={item.createdAt}>{TIME_FORMAT.format(new Date(item.createdAt))}</time>
                  </div>
                  <div className="ph-wallet-amount">
                    {changes.map(({ key, label, amount }) => (
                      <span key={key} className={amount > 0n ? "in" : "out"}>
                        {amount > 0n ? "+" : "−"}{NUMBER_FORMAT.format(amount > 0n ? amount : -amount)} {label}
                      </span>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {page?.items.length === 0 && <p>Chưa có giao dịch.</p>}
      {loading && <p role="status">Đang tải lịch sử…</p>}
      {error && <p role="alert">Không tải được lịch sử giao dịch.</p>}
      {error && (
        <button
          type="button"
          className="gpn-btn alt"
          onClick={() => {
            setError(false);
            setLoading(true);
            setRetry((value) => value + 1);
          }}
        >
          Thử lại
        </button>
      )}
      {page?.nextCursor && !error && (
        <button
          type="button"
          className="gpn-btn alt"
          disabled={loading}
          onClick={() => {
            setLoading(true);
            setCursor(page.nextCursor);
          }}
        >
          Xem thêm
        </button>
      )}
    </>
  );
}
