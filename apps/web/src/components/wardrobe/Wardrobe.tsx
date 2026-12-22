"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { ApiRoutes, type Outfit, type Wardrobe as Owned } from "@avoria/contracts";
import { CATALOG, fits, palettesFor, WARDROBE_CONFIG, withoutArea, type WardrobeConfig } from "@avoria/game-config";
import { api, ApiError, idempotentApi } from "../../lib/api";
import { Icon } from "../icons";
import { AlertDialog, ItemCard } from "../ui";
import { freeColors, missingFrom, paletteId, presetOutfit, wearItem, wornPreset } from "./outfit-state";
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
export function PaletteRow({ outfit, item, name, owned, onPick }: {
  outfit: Outfit;
  item: string;
  name: string;
  /** Bỏ trống thì mọi màu đều dùng được. */
  owned?: string[];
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

const TABS = { preset: "Bộ phối", hair: "Tóc", top: "Áo", bottom: "Quần", dress: "Đầm", shoes: "Giày dép", accessory: "Phụ kiện" } as const;
type Tab = keyof typeof TABS;

const reasonFor = (code: string) =>
  code === "pin-polaris" ? "Ghim này cài trên áo Tuxedo" : /^(tiara|headpiece)/.test(code) ? "Cần tóc búi cao" : "Không hợp tóc hoặc áo đang mặc";

/** Tủ đồ: thử món nào cũng được, mua phần còn thiếu rồi mặc. Dùng ở màn Tủ đồ và Tiệm May. */
export function Wardrobe({ saved, owned: initialOwned, level, cfg = WARDROBE_CONFIG, stageHeight = 340, onSaved, onToast }: {
  saved: Outfit;
  owned: Owned;
  level: number;
  cfg?: WardrobeConfig;
  stageHeight?: number;
  onSaved(outfit: Outfit): Promise<void> | void;
  onToast(message: string): void;
}) {
  const [outfit, setOutfit] = useState(saved);
  const [owned, setOwned] = useState(initialOwned);
  // Màu đã chọn cho từng món, cởi ra mặc lại vẫn còn.
  const [picked, setPicked] = useState(saved.colors);
  const [tab, setTab] = useState<Tab>("preset");
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const { body } = outfit;
  const catalog = CATALOG[body === "nu" ? "Nữ" : "Nam"]!;
  const missing = useMemo(() => missingFrom(outfit, owned, level, cfg), [outfit, owned, level, cfg]);
  const blocked = missing.find((item) => item.blocked);
  const total = missing.reduce((sum, item) => sum + item.priceXu, 0);
  const bundle = wornPreset(outfit, cfg);
  const same = JSON.stringify([[...saved.items].sort(), saved.items.map((item) => paletteId(saved, item))]) ===
    JSON.stringify([[...outfit.items].sort(), saved.items.map((item) => paletteId(outfit, item))]);

  const change = (next: Outfit) => {
    setNote("");
    setOutfit(next);
  };
  const wear = (code: string) => {
    if (!outfit.items.includes(code) && !fits(catalog, withoutArea(outfit.items, code), code)) return setNote(reasonFor(code));
    change(wearItem({ ...outfit, colors: picked }, code, cfg));
  };
  const paint = (item: string, id: string) => {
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
      await onSaved(next);
      onToast(missing.length ? "Đã mua và mặc bộ mới" : "Đã thay đồ");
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
  const items = Object.entries(cfg.items).filter(([code, item]) =>
    item.slot === tab && item.bodies.includes(body) && (owned.items.includes(code) || (item.enabled && !item.presetOnly)));
  const tabs = (Object.keys(TABS) as Tab[]).filter((id) =>
    id === "preset" || Object.entries(cfg.items).some(([code, item]) =>
      item.slot === id && item.bodies.includes(body) && (owned.items.includes(code) || !item.presetOnly)));

  return (
    <div className={styles.wardrobe}>
      <div className={styles.stage}>
        <Preview preset={{ id: "outfit", colors: { top: "", bottom: "", hair: "" }, clip: "idle", outfit }} view={[1.5, 1.35, 2.9, 0, 0.9, 0]} orbit height={stageHeight} />
      </div>
      <div className={styles.controls}>
        <div className={styles.tabs} role="tablist" aria-label="Loại đồ">
          {tabs.map((id) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
              {id === "bottom" && body === "nu" ? "Quần, váy" : TABS[id]}
            </button>
          ))}
        </div>
        <div className={styles.grid}>
          {tab === "preset"
            ? Object.entries(cfg.presets)
                .filter(([code, preset]) => preset.body === body && (preset.enabled || owned.presets.includes(code)))
                .map(([code, preset]) => card(code, preset, bundle === code, owned.presets.includes(code), () => {
                  const next = presetOutfit(code, cfg);
                  setPicked({ ...picked, ...Object.fromEntries(next.items.map((item) => [item, next.colors[item] ?? palettesFor(item)[0]?.id ?? ""])) });
                  change(next);
                }))
            : items.map(([code, item]) => card(code, item, outfit.items.includes(code), owned.items.includes(code), () => wear(code)))}
        </div>
        {outfit.items
          .filter((code) => tab === "preset" ? false : cfg.items[code]?.slot === tab)
          .map((code) => (
            <PaletteRow key={code} outfit={outfit} item={code} name={cfg.items[code]!.name}
              owned={freeColors(code, cfg) ? undefined : owned.palettes} onPick={(id) => paint(code, id)} />
          ))}
        <p className={styles.note} role="status">
          {note || blocked?.blocked && `${blocked.name}: ${blocked.blocked}` ||
            (missing.length ? `Chưa có: ${missing.map((item) => item.name).join(", ")}` : "Kéo để xoay nhân vật")}
        </p>
        <div className={styles.actions}>
          <button type="button" className="gpn-btn" disabled={busy || !!blocked || (same && !missing.length)}
            onClick={() => (missing.length ? setAsking(true) : void finish())}>
            {busy ? "Đang thay đồ…" : missing.length ? `Mua và mặc · ${xu(total)}` : same ? "Đang mặc bộ này" : "Mặc bộ này"}
          </button>
          {!same && (
            <button type="button" className="gpn-btn alt" disabled={busy} onClick={() => { setPicked(saved.colors); change(saved); }}>
              Về bộ cũ
            </button>
          )}
        </div>
      </div>
      {asking && (
        <AlertDialog
          title={missing.length > 1 ? `Mua ${missing.length} món?` : `Mua ${missing[0]!.name}?`}
          message={`${missing.map((item) => `${item.name} (${xu(item.priceXu)})`).join(", ")}. Tổng cộng ${xu(total)}.`}
          cancel="Để sau"
          action="Mua và mặc"
          onCancel={() => setAsking(false)}
          onAction={() => void finish()}
        />
      )}
    </div>
  );
}
