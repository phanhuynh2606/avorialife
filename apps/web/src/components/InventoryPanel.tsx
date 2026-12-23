"use client";

import { DEFAULT_GAMEPLAY_CONFIG, type GameplayConfig, isFishingCatch, LETTERS } from "@avoria/game-config";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GiCardboardBox, GiMeal, GiPadlock, GiPlantSeed, GiSparkles, GiWheat } from "./icons";
import { api, idempotentApi, ApiError } from "../lib/api";
import { Icon } from "./icons";
import { ItemIcon } from "./ItemIcon";
import { DetailBar, GamePanel, ItemCard, PanelLoading } from "./ui";
import { useProgressiveList } from "../hooks/use-progressive-list";

export type InvItem = {
  id: string;
  slot: number;
  code: string;
  name: string;
  type: string;
  quantity: number;
  lockedForDelivery?: boolean;
};
type Storage = { capacity: number; items: InvItem[] };
export type InventoryData = { bag: Storage & { deliveryItems?: InvItem[] }; chest?: Storage };

interface InventoryPanelProps {
  foodConfig?: Pick<GameplayConfig, "food" | "cooking">;
  embedded?: boolean;
  onClose: () => void;
  onSell?: (item: InvItem, quantity: number) => void;
  onPlantSeed?: (item: InvItem) => void;
  onUseFertilizer?: (item: InvItem) => void;
  onChanged?: () => void;
  onToast?: (text: string) => void;
  mockData?: InventoryData;
  /** Bấm rương Nhà kho ngoài vườn thì mở thẳng tab Nhà kho. */
  initialTab?: "bag" | "chest";
}

type GroupKey = "delivery" | "seed" | "crop" | "fert" | "feed" | "other";

const GROUPS: { key: GroupKey; label: string; icon: React.ReactNode }[] = [
  { key: "delivery", label: "Hàng đang giao", icon: <GiCardboardBox /> },
  { key: "seed", label: "Hạt giống", icon: <GiPlantSeed /> },
  { key: "crop", label: "Nông sản", icon: <GiWheat /> },
  { key: "fert", label: "Phân bón", icon: <GiSparkles /> },
  { key: "feed", label: "Thức ăn", icon: <GiMeal /> },
  { key: "other", label: "Vật phẩm", icon: <GiCardboardBox /> },
];

function groupOf(item: InvItem): GroupKey {
  if (item.lockedForDelivery) return "delivery";
  if (item.type === "SEED" || item.code.startsWith("seed_")) return "seed";
  if (item.type === "CROP" || item.code.startsWith("crop_")) return "crop";
  if (item.code.startsWith("fert_")) return "fert";
  if (item.type === "ANIMAL_FEED" || item.type === "FOOD" || item.code.startsWith("feed_")) return "feed";
  return "other";
}

/** Túi đồ dùng khung GamePanel: nhóm theo loại, ô vuông ItemCard, thanh chi tiết ở đáy với nút theo loại. */
export function InventoryPanel({
  foodConfig = DEFAULT_GAMEPLAY_CONFIG,
  embedded = false,
  onClose,
  onSell,
  onPlantSeed,
  onUseFertilizer,
  onChanged,
  onToast,
  mockData,
  initialTab = "bag",
}: InventoryPanelProps) {
  const [inv, setInv] = useState<InventoryData | null>(mockData ?? null);
  const [selected, setSelected] = useState<InvItem | null>(null);
  const [saleQty, setSaleQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const [tab, setTab] = useState<"bag" | "chest">(initialTab);

  const load = useCallback(async () => {
    if (mockData) return;
    const data = await api<InventoryData>("v1/inventory");
    setInv(data);
  }, [mockData]);

  useEffect(() => {
    if (mockData) return;
    load().catch((e) => setError(e instanceof ApiError ? e.message : "Không tải được túi đồ"));
  }, [load, mockData]);

  const { groups, count } = useMemo(() => {
    if (!inv) return { groups: [], count: 0 };
    const map = new Map<GroupKey, InvItem[]>();
    const items = tab === "chest" ? inv.chest?.items ?? [] : [
      ...inv.bag.items,
      ...(inv.bag.deliveryItems ?? []).map((item) => ({ ...item, lockedForDelivery: true })),
    ];
    for (const it of items) {
      if (it.quantity <= 0) continue;
      const g = groupOf(it);
      const list = map.get(g) ?? [];
      list.push(it);
      map.set(g, list);
    }
    let count = 0;
    const groups = GROUPS.flatMap((g) => {
      const items = map.get(g.key);
      if (!items?.length) return [];
      const offset = count;
      count += items.length;
      return [{ ...g, items, offset }];
    });
    return { groups, count };
  }, [inv, tab]);
  const itemLimit = useProgressiveList(count, tab);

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
      const res = await idempotentApi<{ recovered?: number }>("v1/inventory/eat", {
        method: "POST", body: JSON.stringify({ itemCode: item.code }),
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

  const energyGain = selected ? (foodConfig.food.raw[selected.code] ?? foodConfig.cooking.recipes[selected.code]?.energy) : undefined;
  const chestCap = inv?.chest?.capacity ?? 0;

  // Cất/lấy cả chồng sang ô trống đầu tiên của bên kia (server gộp nếu trùng món)
  async function move(item: InvItem, from: "INVENTORY" | "CHEST") {
    if (busyRef.current || !inv) return;
    const to = from === "INVENTORY" ? "CHEST" : "INVENTORY";
    const dest = to === "CHEST" ? inv.chest! : inv.bag;
    const same = dest.items.find((i) => i.code === item.code);
    let slot = same?.slot ?? 0;
    if (!same) while (
      dest.items.some((i) => i.slot === slot) ||
      (to === "INVENTORY" && inv.bag.deliveryItems?.some((i) => i.slot === slot))
    ) slot++;
    if (slot >= dest.capacity) return setError(to === "CHEST" ? "Nhà kho đã đầy." : "Túi đã đầy.");
    busyRef.current = true; setBusy(true); setError(null);
    try {
      const result = await idempotentApi<{ moved: number }>("v1/inventory/move", {
        method: "POST",
        body: JSON.stringify({
          sourceStorage: from, sourceSlot: item.slot, sourceItemId: item.id,
          targetStorage: to, targetSlot: slot, targetItemId: same?.id ?? null,
        }),
      });
      if (result.moved === 0) setError("Chồng vật phẩm ở ô đích đã đầy.");
      setSelected(null);
      onChanged?.();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Không chuyển được đồ.");
    } finally {
      await load().catch(() => undefined);
      busyRef.current = false;
      setBusy(false);
    }
  }

  function renderFooter() {
    if (selected?.lockedForDelivery)
      return <div className="gpn-foot-hint">Hàng đang giao · {selected.quantity} × {selected.name}</div>;
    if (tab === "chest") {
      if (!selected) return chestCap ? <div className="gpn-foot-hint">Chọn món trong Nhà kho để lấy ra túi.</div> : null;
      return <DetailBar icon={<ItemIcon code={selected.code} type={selected.type} size={44} />} name={selected.name} meta={`Trong kho: ${selected.quantity}`}
        actionLabel="Lấy ra túi" actionDisabled={busy} onAction={() => void move(selected, "CHEST")} />;
    }
    if (selected && chestCap) {
      // còn kho thì món nào trong túi cũng cất được; thao tác riêng theo loại vẫn ở dòng dưới
      return <>{renderBagFooter()}<button type="button" className="gpn-btn sm alt" disabled={busy} onClick={() => void move(selected, "INVENTORY")}>Cất vào Nhà kho</button></>;
    }
    return renderBagFooter();
  }

  function renderBagFooter() {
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
    if (kind === "crop" || isFishingCatch(selected.code)) {
      return (
        <DetailBar
          icon={icon}
          name={selected.name}
          meta={meta}
          key={selected.id}
          qty={onSell ? Math.min(saleQty, selected.quantity) : undefined}
          onQty={setSaleQty}
          maxQty={selected.quantity}
          actionLabel="Bán"
          actionDisabled={busy || !onSell}
          onAction={() => onSell?.(selected, Math.min(saleQty, selected.quantity))}
          extraAction={
            energyGain
              ? { label: `Dùng (+${energyGain} Thể lực)`, disabled: busy, onClick: () => void eat(selected) }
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
    if (energyGain) {
      return (
        <DetailBar
          icon={icon}
          name={selected.name}
          meta={meta}
          actionLabel={busy ? "Đang dùng…" : `Dùng (+${energyGain} Thể lực)`}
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
      <GamePanel embedded={embedded} title={letter.title} icon={<Icon.bag />} onClose={() => setReading(null)}>
        <div className="gpn-qlist">
          {embedded && <button type="button" className="gpn-btn alt" onClick={() => setReading(null)}>Về túi đồ</button>}
          {embedded && <h3>{letter.title}</h3>}
          {letter.lines.map((l, i) => <p key={i}>{l}</p>)}
        </div>
      </GamePanel>
    );

  const activeStorage = tab === "chest" ? inv?.chest : inv?.bag;
  const bagUsed = (inv?.bag.items.length ?? 0) + (inv?.bag.deliveryItems?.length ?? 0);
  const usedSlots = tab === "chest" ? inv?.chest?.items.length ?? 0 : bagUsed;
  const capSlots = activeStorage?.capacity ?? 0;
  const capPct = capSlots > 0 ? Math.min(100, (usedSlots / capSlots) * 100) : 0;

  return (
    <GamePanel embedded={embedded}
      title="Túi đồ"
      icon={<Icon.bag />}
      onClose={onClose}
      tabs={
        inv
          ? [
              { id: "bag", label: `Túi ${bagUsed}/${inv.bag.capacity}` },
              {
                id: "chest",
                label: chestCap ? `Nhà kho ${inv.chest!.items.length}/${chestCap}` : "Nhà kho",
                icon: !chestCap ? <GiPadlock /> : undefined,
              },
            ]
          : undefined
      }
      tab={tab}
      onTab={(id) => { setTab(id as "bag" | "chest"); setSelected(null); }}
      footer={renderFooter()}
    >
      {error && (
        <div className="gpn-alert" role="alert">
          {error}
        </div>
      )}
      {inv && capSlots > 0 && (
        <div className={`gpn-cap${capPct >= 100 ? " full" : capPct >= 85 ? " warn" : ""}`}>
          <div className="gpn-cap-head">
            <span>{tab === "chest" ? "Sức chứa Nhà kho" : "Sức chứa Túi đồ"}</span>
            <b className="num">
              {usedSlots}/{capSlots} ô
            </b>
          </div>
          <div className="gpn-cap-track">
            <i style={{ width: `${capPct}%` }} />
          </div>
        </div>
      )}
      {!inv && !error && <PanelLoading label="Đang mở túi…" />}
      {inv && count === 0 && <div className="gpn-empty">{tab === "chest" ? (chestCap ? "Nhà kho đang trống. Chọn món trong Túi → Cất vào Nhà kho." : "Chưa có Nhà kho. Bấm vào nhà trong vườn để nâng nhà lên cấp 2.") : "Túi đồ đang trống, ghé Chú Sáu mua hạt giống nhé!"}</div>}
      {inv && count > 0 && (
        <div className="gpn-groups">
          {groups.filter((g) => g.offset < itemLimit).map((g) => (
            <section key={g.key} className="gpn-group">
              <h3 className="gpn-group-title">
                <span aria-hidden>{g.icon}</span>
                <span>{g.label}</span>
                <b className="num">{g.items.length}</b>
              </h3>
              <div className="gpn-grid">
                {g.items.slice(0, itemLimit - g.offset).map((it) => (
                  <ItemCard
                    key={it.id}
                    icon={<ItemIcon code={it.code} type={it.type} size={46} />}
                    name={it.name}
                    count={it.quantity}
                    selected={selected?.id === it.id}
                    onClick={() => { setSelected(it); setSaleQty(1); }}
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
