"use client";

import React from "react";
import { Package } from "lucide-react";
import { INVENTORY_MAX_SLOTS, INVENTORY_MAX_STACK } from "../../../constants";
import { cn } from "../../../lib/utils";

export interface InventoryItem {
  name: string;
  qty: number;
  icon?: string;
  slotIndex: number;
}

interface PlayerInventoryGridProps {
  items: InventoryItem[];
}

// Lưới 35 ô túi đồ người chơi theo chuẩn Board 03
export function PlayerInventoryGrid({ items }: PlayerInventoryGridProps) {
  const slots = Array.from(
    { length: INVENTORY_MAX_SLOTS },
    (_, i) => items.find((item) => item.slotIndex === i) || null,
  );
  const usedSlotsCount = items.length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            Túi đồ người chơi ({INVENTORY_MAX_SLOTS} ô)
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            Sức chứa: {usedSlotsCount} / {INVENTORY_MAX_SLOTS} ô · Xếp chồng tối
            đa {INVENTORY_MAX_STACK} / ô
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/12 px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
          Trạng thái: Bình thường
        </span>
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-7 gap-2.5">
        {slots.map((slot, idx) => (
          <div
            key={idx}
            className={cn(
              "min-h-[84px] rounded-xl p-2.5 flex flex-col justify-between transition-colors",
              slot
                ? "border border-border bg-card shadow-sm hover:border-primary/40"
                : "border border-dashed border-border/70 bg-muted/30",
            )}
          >
            {slot ? (
              <>
                <div className="flex items-center justify-between">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/12 text-primary">
                    <Package className="h-3.5 w-3.5" />
                  </div>
                  <span className="font-mono text-[11px] font-bold text-primary tabular-nums">
                    ×{slot.qty}
                  </span>
                </div>
                <div
                  title={slot.name}
                  className="mt-2 truncate text-xs font-semibold text-foreground"
                >
                  {slot.name}
                </div>
              </>
            ) : (
              <div className="flex h-full items-center justify-center font-mono text-[11px] text-muted-foreground/60">
                #{idx + 1}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
