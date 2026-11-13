"use client";

import React, { useEffect, useState } from "react";
import { api, ApiError } from "../lib/api";

type Item = {
  id: string;
  slot: number;
  code: string;
  name: string;
  type: string;
  quantity: number;
};
type Inventory = { bag: { capacity: number; items: Item[] } };

const ICON: Record<string, string> = {
  SEED: "🌱",
  CROP: "🥕",
  ANIMAL_FEED: "🌾",
  FASHION: "👕",
  TOOL: "🛠️",
  FOOD: "🍲",
  MATERIAL: "📦",
};

/** Túi đồ: lưới đủ số ô theo sức chứa (ô trống vẫn hiện), dữ liệu đọc thẳng từ API. */
export function InventoryPanel({ onClose }: { onClose: () => void }) {
  const [inv, setInv] = useState<Inventory | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Inventory>("v1/inventory")
      .then(setInv)
      .catch((e) =>
        setError(e instanceof ApiError ? e.message : "Không tải được túi đồ"),
      );
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const bySlot = new Map(inv?.bag.items.map((i) => [i.slot, i]));
  return (
    <div
      onClick={onClose}
      style={{
        position: "absolute",
        inset: 0,
        display: "grid",
        placeItems: "center",
        background: "rgba(0,0,0,0.35)",
      }}
    >
      <section
        className="panel"
        role="dialog"
        aria-modal="true"
        aria-label="Túi đồ"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(520px, calc(100vw - 32px))",
          maxHeight: "80dvh",
          overflow: "auto",
          padding: 16,
        }}
      >
        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 12,
          }}
        >
          <strong style={{ fontSize: 18 }}>🎒 Túi đồ</strong>
          <span
            className="num"
            style={{ color: "var(--text-dim)", fontSize: 13 }}
          >
            {inv ? `${inv.bag.items.length}/${inv.bag.capacity} ô` : ""}
          </span>
          <button
            className="btn"
            onClick={onClose}
            aria-label="Đóng túi đồ"
            style={{ padding: "0 12px" }}
          >
            ✕
          </button>
        </header>
        {error && <div className="alert">{error}</div>}
        {!inv && !error && (
          <div style={{ color: "var(--text-dim)" }}>Đang mở túi…</div>
        )}
        {inv && (
          <ul
            style={{
              listStyle: "none",
              margin: 0,
              padding: 0,
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(64px, 1fr))",
              gap: 8,
            }}
          >
            {Array.from({ length: inv.bag.capacity }, (_, slot) => {
              const it = bySlot.get(slot);
              return (
                <li
                  key={slot}
                  title={it ? `${it.name} × ${it.quantity}` : "Ô trống"}
                  style={{
                    position: "relative",
                    aspectRatio: "1",
                    borderRadius: 8,
                    border: "1px solid var(--panel-edge)",
                    background: it
                      ? "rgba(255,255,255,0.08)"
                      : "rgba(0,0,0,0.2)",
                    display: "grid",
                    placeItems: "center",
                    fontSize: 26,
                  }}
                >
                  {it && (
                    <>
                      <span aria-hidden>{ICON[it.type] ?? "📦"}</span>
                      <span
                        className="num"
                        style={{
                          position: "absolute",
                          right: 4,
                          bottom: 2,
                          fontSize: 12,
                          fontWeight: 700,
                        }}
                      >
                        {it.quantity}
                      </span>
                      <span
                        style={{
                          position: "absolute",
                          left: 4,
                          right: 4,
                          top: 2,
                          fontSize: 10,
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          textAlign: "center",
                        }}
                      >
                        {it.name}
                      </span>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
