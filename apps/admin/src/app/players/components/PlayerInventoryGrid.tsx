"use client";

import React from "react";
import { INVENTORY_MAX_SLOTS, INVENTORY_MAX_STACK } from "../../../constants";

export interface InventoryItem {
  name: string;
  qty: number;
  icon: string;
  slotIndex: number;
}

interface PlayerInventoryGridProps {
  items: InventoryItem[];
}

// Lưới 35 ô túi đồ người chơi theo chuẩn Board 03
export function PlayerInventoryGrid({ items }: PlayerInventoryGridProps) {
  const slots = Array.from({ length: INVENTORY_MAX_SLOTS }, (_, i) => items.find((item) => item.slotIndex === i) || null);
  const usedSlotsCount = items.length;

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
        <div>
          <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>Túi đồ người chơi (35 ô)</h3>
          <p style={{ margin: "4px 0 0", fontSize: "12px", color: "#59615A" }}>
            Sức chứa: {usedSlotsCount} / {INVENTORY_MAX_SLOTS} ô · Xếp chồng tối đa {INVENTORY_MAX_STACK} / ô
          </p>
        </div>
        <span style={{ fontSize: "12px", backgroundColor: "#E5F1EA", color: "#14502F", padding: "4px 10px", borderRadius: "999px", fontWeight: 600 }}>
          Trạng thái: Bình thường
        </span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(90px, 1fr))", gap: "10px" }}>
        {slots.map((slot, idx) => (
          <div
            key={idx}
            style={{
              minHeight: "84px",
              borderRadius: "8px",
              padding: "8px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              backgroundColor: slot ? "#FFFFFF" : "#F6F7F5",
              border: slot ? "1px solid #D3D8D1" : "1px dashed #D3D8D1",
              boxShadow: slot ? "0 1px 3px rgba(0,0,0,0.05)" : "none",
            }}
          >
            {slot ? (
              <>
                <div style={{ fontSize: "20px" }}>{slot.icon}</div>
                <div>
                  <div style={{ fontSize: "12px", fontWeight: 600, color: "#161A17", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {slot.name}
                  </div>
                  <div style={{ fontSize: "11px", color: "#1E6B47", fontWeight: 700 }}>
                    ×{slot.qty}
                  </div>
                </div>
              </>
            ) : (
              <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "#8A9A8F", fontSize: "11px" }}>
                Trống
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
