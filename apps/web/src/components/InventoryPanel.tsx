"use client";

import React, { useEffect, useState } from "react";
import { api, ApiError } from "../lib/api";
import { Sheet } from "./ui";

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

/** Túi đồ dạng Sheet: lưới đủ số ô theo sức chứa (ô trống vẫn hiện), dữ liệu đọc thẳng từ API. */
export function InventoryPanel({ onClose }: { onClose: () => void }) {
  const [inv, setInv] = useState<Inventory | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Inventory>("v1/inventory")
      .then(setInv)
      .catch((e) => setError(e instanceof ApiError ? e.message : "Không tải được túi đồ"));
  }, []);

  const bySlot = new Map(inv?.bag.items.map((i) => [i.slot, i]));
  return (
    <Sheet
      title="Túi đồ"
      onClose={onClose}
      trailing={
        <span className="num" style={{ fontSize: 13, color: "var(--text-dim)" }}>
          {inv ? `${inv.bag.items.length}/${inv.bag.capacity}` : ""}
        </span>
      }
    >
      {error && <div className="alert">{error}</div>}
      {!inv && !error && <div style={{ color: "var(--text-dim)", padding: "0 16px" }}>Đang mở túi…</div>}
      {inv && (
        <ul
          style={{
            listStyle: "none",
            margin: 0,
            padding: 0,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(68px, 1fr))",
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
                  borderRadius: 20,
                  background: it ? "rgba(255,255,255,0.85)" : "var(--fill-2)",
                  boxShadow: it ? "0 2px 20px rgba(0,0,0,0.06)" : undefined,
                  display: "grid",
                  placeItems: "center",
                  fontSize: 26,
                }}
              >
                {it && (
                  <>
                    <span aria-hidden>{ICON[it.type] ?? "📦"}</span>
                    <span className="num" style={{ position: "absolute", right: 8, bottom: 4, fontSize: 12, fontWeight: 590 }}>
                      {it.quantity}
                    </span>
                    <span
                      style={{
                        position: "absolute",
                        left: 6,
                        right: 6,
                        top: 4,
                        fontSize: 10,
                        fontWeight: 590,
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
    </Sheet>
  );
}
