"use client";

import {
  WalletLedgerPageSchema,
  WalletRoutes,
  type WalletLedgerPage,
} from "@avoria/contracts";
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import type { Profile } from "../Hud";

const CURRENCIES = [
  { key: "gold", label: "Xu" },
  { key: "gems", label: "Ngọc" },
  { key: "tickets", label: "Phiếu" },
] as const;
const DATE_FORMAT = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});
const LEDGER_PATH = `${WalletRoutes.BASE}/${WalletRoutes.LEDGER}`;

interface PhoneWalletProps {
  profile: Pick<Profile, "gold" | "gems" | "tickets">;
}

export function PhoneWallet({ profile }: PhoneWalletProps) {
  const [page, setPage] = useState<WalletLedgerPage>();
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const path = cursor
      ? `${LEDGER_PATH}?cursor=${encodeURIComponent(cursor)}`
      : LEDGER_PATH;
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
  }, [cursor, retry]);

  return (
    <>
      <article>
        <strong>Số dư</strong>
        {CURRENCIES.map(({ key, label }) => (
          <p key={key}>
            {BigInt(profile[key] ?? 0).toLocaleString("vi-VN")} {label}
          </p>
        ))}
      </article>
      <h3>Lịch sử giao dịch</h3>
      {page?.items.map((item) => (
        <article key={item.id}>
          <strong>{item.reason}</strong>
          <p>
            <time dateTime={item.createdAt}>
              {DATE_FORMAT.format(new Date(item.createdAt))}
            </time>
          </p>
          {CURRENCIES.map(({ key, label }) => {
            const change = BigInt(item.changes[key]);
            return change === 0n ? null : (
              <p key={key} className="num">
                {change > 0n ? "+" : ""}
                {change.toLocaleString("vi-VN")} {label}
              </p>
            );
          })}
        </article>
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
