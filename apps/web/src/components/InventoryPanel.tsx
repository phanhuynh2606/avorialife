"use client";

import { FOOD_CONFIG, LETTERS } from "@avoria/game-config";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GiCardboardBox, GiMeal, GiPlantSeed, GiSparkles, GiWheat } from "./icons";
import { api, ApiError } from "../lib/api";
import { Icon } from "./icons";
import { ItemIcon } from "./ItemIcon";
import { DetailBar, GamePanel, ItemCard } from "./ui";

export type InvItem = {
  id: string;
  slot: number;
  code: string;
  name: string;
  type: string;
  quantity: number;
};
export type InventoryData = { bag: { capacity: number; items: InvItem[] } };

interface InventoryPanelProps {
  onClose: () => void;
  onSell?: () => void;
  onPlantSeed?: (item: InvItem) => void;
  onUseFertilizer?: (item: InvItem) => void;
  onChanged?: () => void;
  onToast?: (text: string) => void;
  mockData?: InventoryData;
}

type GroupKey = "seed" | "crop" | "fert" | "feed" | "other";

const GROUPS: { key: GroupKey; label: string; icon: React.ReactNode }[] = [
  { key: "seed", label: "Hạt giống", icon: <GiPlantSeed /> },
  { key: "crop", label: "Nông sản", icon: <GiWheat /> },
  { key: "fert", label: "Phân bón", icon: <GiSparkles /> },
  { key: "feed", label: "Thức ăn", icon: <GiMeal /> },
  { key: "other", label: "Vật phẩm", icon: <GiCardboardBox /> },
];

function groupOf(item: InvItem): GroupKey {
  if (item.type === "SEED" || item.code.startsWith("seed_")) return "seed";
  if (item.type === "CROP" || item.code.startsWith("crop_")) return "crop";
  if (item.code.startsWith("fert_")) return "fert";
  if (item.type === "ANIMAL_FEED" || item.type === "FOOD" || item.code.startsWith("feed_")) return "feed";
  return "other";
}

/** Túi đồ dùng khung GamePanel: nhóm theo loại, ô vuông ItemCard, thanh chi tiết ở đáy với nút theo loại. */
export function InventoryPanel({
  onClose,
  onSell,
  onPlantSeed,
  onUseFertilizer,
  onChanged,
  onToast,
  mockData,
}: InventoryPanelProps) {
  const [inv, setInv] = useState<InventoryData | null>(mockData ?? null);
  const [selected, setSelected] = useState<InvItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);

  const load = useCallback(async () => {
    if (mockData) return;
    const data = await api<InventoryData>("v1/inventory");
    setInv(data);
  }, [mockData]);

  useEffect(() => {
    if (mockData) return;
    load().catch((e) => setError(e instanceof ApiError ? e.message : "Không tải được túi đồ"));
  }, [load, mockData]);

  const grouped = useMemo(() => {
    if (!inv) return [];
    const map = new Map<GroupKey, InvItem[]>();
    for (const it of inv.bag.items) {
      if (it.quantity <= 0) continue;
      const g = groupOf(it);
      const list = map.get(g) ?? [];
      list.push(it);
      map.set(g, list);
    }
    return GROUPS.map((g) => ({ ...g, items: map.get(g.key) ?? [] })).filter((g) => g.items.length > 0);
  }, [inv]);

  async function eat(item: InvItem) {
    if (busyRef.current) return;
    if (mockData) {
      onToast?.(`✓ Đã dùng 1 ${item.name}`);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ recovered?: number }>("v1/inventory/eat", {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({ itemCode: item.code }),
      });
      onToast?.(res.recovered ? `✓ Hồi +${res.recovered} thể lực` : `✓ Đã dùng ${item.name}`);
      onChanged?.();
      await load();
      setSelected((prev) => {
        if (!prev) return null;
        return prev.quantity > 1 ? { ...prev, quantity: prev.quantity - 1 } : null;
      });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Không thể sử dụng vật phẩm lúc này.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const rawGain = selected ? FOOD_CONFIG.raw[selected.code] : undefined;

  function renderFooter() {
    if (!selected) {
      return <div className="gpn-foot-hint">Chọn một vật phẩm trong túi để xem chi tiết hoặc thao tác.</div>;
    }
    const kind = groupOf(selected);
    const icon = <ItemIcon code={selected.code} type={selected.type} size={44} />;
    const meta = `Trong túi: ${selected.quantity}`;

    if (kind === "seed") {
      return (
        <DetailBar
          icon={icon}
          name={selected.name}
          meta={meta}
          actionLabel="Gieo"
          onAction={() => onPlantSeed?.(selected)}
        />
      );
    }
    if (kind === "crop") {
      return (
        <DetailBar
          icon={icon}
          name={selected.name}
          meta={meta}
          actionLabel="Bán"
          onAction={() => onSell?.()}
          extraAction={
            rawGain
              ? { label: `Dùng (+${rawGain} Thể lực)`, disabled: busy, onClick: () => void eat(selected) }
              : undefined
          }
        />
      );
    }
    if (LETTERS[selected.code]) {
      return <DetailBar icon={icon} name={selected.name} meta={meta} actionLabel="Đọc" onAction={() => setReading(selected.code)} />;
    }
    if (kind === "fert") {
      return (
        <DetailBar
          icon={icon}
          name={selected.name}
          meta={meta}
          actionLabel="Dùng"
          onAction={() => onUseFertilizer?.(selected)}
        />
      );
    }
    if (rawGain) {
      return (
        <DetailBar
          icon={icon}
          name={selected.name}
          meta={meta}
          actionLabel={busy ? "Đang dùng…" : `Dùng (+${rawGain} Thể lực)`}
          actionDisabled={busy}
          onAction={() => void eat(selected)}
        />
      );
    }
    return (
      <DetailBar
        icon={icon}
        name={selected.name}
        meta={kind === "feed" ? `${meta} · Dùng cho máng ăn chuồng` : meta}
        actionLabel="Đóng"
        onAction={onClose}
      />
    );
  }

  const letter = reading ? LETTERS[reading] : undefined;
  if (letter)
    return (
      <GamePanel title={letter.title} icon={<Icon.bag />} onClose={() => setReading(null)}>
        <div className="gpn-qlist">
          {letter.lines.map((l, i) => <p key={i}>{l}</p>)}
        </div>
      </GamePanel>
    );

  return (
    <GamePanel
      title="Túi đồ"
      icon={<Icon.bag />}
      onClose={onClose}
      tabs={
        inv
          ? [{ id: "bag", label: `Sức chứa ${inv.bag.items.length}/${inv.bag.capacity}` }]
          : undefined
      }
      tab="bag"
      footer={renderFooter()}
    >
      {error && (
        <div className="gpn-alert" role="alert">
          {error}
        </div>
      )}
      {!inv && !error && <div className="gpn-empty">Đang mở túi…</div>}
      {inv && grouped.length === 0 && <div className="gpn-empty">Túi đồ đang trống, ghé Chú Sáu mua hạt giống nhé!</div>}
      {inv && grouped.length > 0 && (
        <div className="gpn-groups">
          {grouped.map((g) => (
            <section key={g.key} className="gpn-group">
              <h3 className="gpn-group-title">
                <span aria-hidden>{g.icon}</span>
                <span>{g.label}</span>
                <b className="num">{g.items.length}</b>
              </h3>
              <div className="gpn-grid">
                {g.items.map((it) => (
                  <ItemCard
                    key={it.id}
                    icon={<ItemIcon code={it.code} type={it.type} size={46} />}
                    name={it.name}
                    count={it.quantity}
                    selected={selected?.id === it.id}
                    onClick={() => setSelected(it)}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </GamePanel>
  );
}
