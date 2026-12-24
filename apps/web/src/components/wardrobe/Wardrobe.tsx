"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { ApiRoutes, type Outfit, type Wardrobe as Owned } from "@avoria/contracts";
import { CATALOG, fits, palettesFor, WARDROBE_CONFIG, withoutArea, type WardrobeConfig } from "@avoria/game-config";
import { api, ApiError, idempotentApi } from "../../lib/api";
import { Icon } from "../icons";
import { AlertDialog, ItemCard } from "../ui";
import { cameraViewForFrame, frameForWardrobe, frameLabel, SALON_TABS, TAILOR_TABS, type WardrobeTab } from "./focus";
import { freeColors, missingFrom, paletteId, presetOutfit, sameOutfit, tailorOutfit, wearItem, wornPreset } from "./outfit-state";
import styles from "./wardrobe.module.css";

const Preview = dynamic(() => import("../../app/create/Preview"), {
  ssr: false,
  loading: () => <p className="gpn-empty">Đang mở gương…</p>,
});

const path = (route: string) => `${ApiRoutes.CHARACTERS.BASE}/${route}`;
const xu = (value: number) => `${value.toLocaleString("vi-VN")} Xu`;
// Bảng màu chỉ ghi phần khác màu gốc, nên ô màu phải ghép với màu gốc của món.
const swatch = (body: Outfit["body"], item: string, colors: Record<string, string>) =>
  Object.values(item.startsWith("hair-") ? colors : { ...CATALOG[body === "nu" ? "Nữ" : "Nam"]!.rules.dyes[item], ...colors }).slice(0, 4);

/** Ô màu của món đang mặc. */
export function PaletteRow({ outfit, item, name, owned, ownedOnly, onPick }: {
  outfit: Outfit;
  item: string;
  name: string;
  /** Bỏ trống thì mọi màu đều dùng được. */
  owned?: string[];
  ownedOnly?: boolean;
  onPick(id: string): void;
}) {
  const palettes = palettesFor(item);
  if (palettes.length < 2) return null;
  const current = paletteId(outfit, item);
  return (
    <div className={styles.palettes} role="group" aria-label={`Màu ${name}`}>
      <strong>{name}</strong>
      <div>
        {palettes.map((palette, i) => {
          const locked = !!owned && i > 0 && !owned.includes(`${item}:${palette.id}`);
          if (ownedOnly && locked) return null;
          return (
            <button
              key={palette.id}
              type="button"
              className={styles.swatch}
              aria-pressed={palette.id === current}
              aria-label={palette.name + (locked ? ", chưa mua" : "")}
              title={palette.name}
              onClick={() => onPick(palette.id)}
            >
              <span aria-hidden>
                {swatch(outfit.body, item, palette.colors).map((hex, k) => <i key={k} style={{ background: hex }} />)}
              </span>
              {locked && <Icon.coin className={styles.coin} aria-hidden />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const TABS: Record<WardrobeTab, string> = {
  preset: "Bộ phối",
  hair: "Tóc",
  top: "Áo",
  bottom: "Quần",
  dress: "Đầm",
  shoes: "Giày dép",
  accessory: "Phụ kiện",
};
export { SALON_TABS, TAILOR_TABS };

const reasonFor = (code: string) =>
  code === "pin-polaris" ? "Ghim này cài trên áo Tuxedo" : /^(tiara|headpiece)/.test(code) ? "Cần tóc búi cao" : "Không hợp tóc hoặc áo đang mặc";

/** Tủ đồ: thử món nào cũng được, mua phần còn thiếu rồi mặc. Dùng ở Tủ đồ, Tiệm May và Tiệm Tóc. */
export function Wardrobe({ saved, owned: initialOwned, level, cfg = WARDROBE_CONFIG, slots, ownedOnly = false, stageHeight = 440, onSaved, onToast }: {
  saved: Outfit;
  owned: Owned;
  level: number;
  cfg?: WardrobeConfig;
  /** Giới hạn danh mục hiển thị (ví dụ Tiệm May bỏ Tóc, Tiệm Chị Ngân chỉ hiện Tóc). */
  slots?: readonly WardrobeTab[];
  ownedOnly?: boolean;
  stageHeight?: number;
  onSaved(outfit: Outfit): Promise<void> | void;
  onToast(message: string): void;
}) {
  const [outfit, setOutfit] = useState(saved);
  const [owned, setOwned] = useState(initialOwned);
  // Màu đã chọn cho từng món, cởi ra mặc lại vẫn còn.
  const [picked, setPicked] = useState(saved.colors);
  const { body } = outfit;
  const presets = Object.entries(cfg.presets).filter(([code, preset]) =>
    preset.body === body && (owned.presets.includes(code) || (!ownedOnly && preset.enabled)));
  const visibleItems = Object.entries(cfg.items).filter(([code, item]) =>
    item.bodies.includes(body) && (owned.items.includes(code) || (!ownedOnly && item.enabled && !item.presetOnly)));
  const allowed = slots ?? (Object.keys(TABS) as WardrobeTab[]);
  const availableTabs = allowed.filter((id) =>
    id === "preset" ? presets.length > 0 : visibleItems.some(([, item]) => item.slot === id));
  const [selectedTab, setSelectedTab] = useState<WardrobeTab>(() => availableTabs[0] ?? "preset");
  const tab = availableTabs.includes(selectedTab) ? selectedTab : (availableTabs[0] ?? "preset");
  const [focusItem, setFocusItem] = useState<string | null>(null);
  const [fullBody, setFullBody] = useState(false);
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const catalog = CATALOG[body === "nu" ? "Nữ" : "Nam"]!;
  const missing = ownedOnly ? [] : missingFrom(outfit, owned, level, cfg);
  const blocked = missing.find((item) => item.blocked);
  const total = missing.reduce((sum, item) => sum + item.priceXu, 0);
  const bundle = wornPreset(outfit, cfg);
  const same = sameOutfit(saved, outfit);

  const activeFocusItem = tab === "accessory"
    ? (focusItem && cfg.items[focusItem]?.slot === "accessory" ? focusItem : outfit.items.find((code) => cfg.items[code]?.slot === "accessory") ?? null)
    : focusItem;
  const autoFrame = frameForWardrobe(tab, activeFocusItem);
  const currentFrame = fullBody ? "full" : autoFrame;
  const cameraView = useMemo(() => cameraViewForFrame(currentFrame), [currentFrame]);

  const switchTab = (next: WardrobeTab) => {
    setSelectedTab(next);
    setFocusItem(null);
    setFullBody(false);
    setNote("");
  };
  const change = (next: Outfit) => {
    setNote("");
    setOutfit(slots && !slots.includes("hair") ? tailorOutfit(next, saved, owned, cfg) : next);
  };
  const wear = (code: string) => {
    setFocusItem(code);
    setFullBody(false);
    if (!outfit.items.includes(code) && !fits(catalog, withoutArea(outfit.items, code), code)) return setNote(reasonFor(code));
    change(wearItem({ ...outfit, colors: picked }, code, cfg));
  };
  const paint = (item: string, id: string) => {
    setFocusItem(item);
    setFullBody(false);
    const colors = { ...picked, [item]: id };
    // Tóc nào cũng chung một màu nhuộm.
    if (item.startsWith("hair-"))
      for (const code of Object.keys(cfg.items)) if (code.startsWith("hair-")) colors[code] = id;
    setPicked(colors);
    change({ ...outfit, colors: Object.fromEntries(outfit.items.flatMap((code) => (colors[code] ? [[code, colors[code]]] : []))) });
  };

  async function finish() {
    setAsking(false);
    setBusy(true);
    try {
      for (const { request } of missing) {
        const result = await idempotentApi<{ wardrobe: Owned }>(path(ApiRoutes.CHARACTERS.ME_WARDROBE_BUY), {
          method: "POST",
          body: JSON.stringify(request),
        });
        setOwned(result.wardrobe);
      }
      const next = await api<Outfit>(path(ApiRoutes.CHARACTERS.ME_OUTFIT), { method: "PUT", body: JSON.stringify(outfit) });
      setOutfit(next);
      setPicked(next.colors);
      await onSaved(next);
      onToast(missing.length ? "Đã mua và mặc bộ mới" : tab === "hair" && availableTabs.length === 1 ? "Đã đổi kiểu tóc" : "Đã thay đồ");
    } catch (cause) {
      onToast(cause instanceof ApiError ? cause.message : "Chưa thay được đồ, hãy thử lại");
    } finally {
      setBusy(false);
    }
  }

  const photo = (code: string) => (
    // eslint-disable-next-line @next/next/no-img-element -- ảnh món tĩnh trong public
    <img className={styles.photo} src={`/images/wardrobe/${body}/${code}.webp`} alt="" loading="lazy" decoding="async" />
  );
  const card = (code: string, sale: { name: string; priceXu: number; unlockLevel: number }, on: boolean, have: boolean, onClick: () => void) => (
    <ItemCard
      key={code}
      icon={photo(code)}
      name={sale.name}
      sub={have ? "Đã có" : xu(sale.priceXu)}
      lockedLevel={!have && level < sale.unlockLevel ? sale.unlockLevel : undefined}
      selected={on}
      disabled={busy}
      onClick={onClick}
    />
  );
  const items = visibleItems.filter(([, item]) => item.slot === tab);
  const hairOnly = availableTabs.length === 1 && tab === "hair";

  return (
    <div className={styles.wardrobe}>
      <div className={styles.stage}>
        <div className={styles.stageBar}>
          <span className={styles.focusTag}>Góc nhìn: {frameLabel(currentFrame)}</span>
          {autoFrame !== "full" && (
            <button
              type="button"
              className={styles.viewToggle}
              onClick={() => setFullBody((prev) => !prev)}
            >
              {fullBody ? "Phóng cận" : "Toàn thân"}
            </button>
          )}
        </div>
        <Preview
          preset={{ clip: "idle", outfit }}
          view={cameraView}
          orbit
          studio
          height={stageHeight}
        />
        <span className={styles.stageHint}>Kéo gương để xoay 360°</span>
      </div>
      <div className={styles.controls}>
        {availableTabs.length > 1 && (
          <div className={styles.tabs} role="tablist" aria-label="Loại đồ">
            {availableTabs.map((id) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => switchTab(id)}>
                {id === "bottom" && body === "nu" ? "Quần, váy" : TABS[id]}
              </button>
            ))}
          </div>
        )}
        <div className={styles.grid}>
          {tab === "preset"
            ? presets
                .map(([code, preset]) => card(code, preset, bundle === code, owned.presets.includes(code), () => {
                  const next = presetOutfit(code, cfg);
                  setPicked({ ...picked, ...Object.fromEntries(next.items.map((item) => [item, next.colors[item] ?? palettesFor(item)[0]?.id ?? ""])) });
                  setFocusItem(null);
                  setFullBody(false);
                  change(next);
                }))
            : items.map(([code, item]) => card(code, item, outfit.items.includes(code), owned.items.includes(code), () => wear(code)))}
        </div>
        {outfit.items
          .filter((code) => tab === "preset" ? false : cfg.items[code]?.slot === tab)
          .map((code) => (
            <PaletteRow key={code} outfit={outfit} item={code} name={cfg.items[code]!.name}
              ownedOnly={ownedOnly} owned={freeColors(code, cfg) ? undefined : owned.palettes} onPick={(id) => paint(code, id)} />
          ))}
        <div className={styles.footer}>
          <p className={styles.note} role="status">
            {note || (blocked?.blocked && `${blocked.name}: ${blocked.blocked}`) ||
              (missing.length
                ? `Cần mua: ${missing.map((item) => item.name).join(", ")}`
                : hairOnly ? "Chọn kiểu tóc và màu nhuộm, ưng rồi hãy lưu." : "Chọn từng món để thử trực tiếp trước gương.")}
          </p>
          <div className={styles.actions}>
            <button type="button" className="gpn-btn" disabled={busy || !!blocked || (same && !missing.length)}
              onClick={() => (missing.length ? setAsking(true) : void finish())}>
              {busy
                ? "Đang lưu…"
                : missing.length
                  ? (hairOnly ? `Đổi tóc · ${xu(total)}` : `Mua và mặc · ${xu(total)}`)
                  : same
                    ? (hairOnly ? "Đang dùng kiểu tóc này" : "Đang mặc bộ này")
                    : (hairOnly ? "Lưu kiểu tóc" : "Mặc bộ này")}
            </button>
            {!same && (
              <button type="button" className="gpn-btn alt" disabled={busy} onClick={() => { setPicked(saved.colors); change(saved); }}>
                {hairOnly ? "Về tóc cũ" : "Về bộ cũ"}
              </button>
            )}
          </div>
        </div>
      </div>
      {asking && (
        <AlertDialog
          title={missing.length > 1 ? `Mua ${missing.length} món?` : `Mua ${missing[0]!.name}?`}
          message={`${missing.map((item) => `${item.name} (${xu(item.priceXu)})`).join(", ")}. Tổng cộng ${xu(total)}.`}
          cancel="Để sau"
          action={hairOnly ? "Mua và đổi tóc" : "Mua và mặc"}
          onCancel={() => setAsking(false)}
          onAction={() => void finish()}
        />
      )}
    </div>
  );
}
