"use client";

import { CATALOG, fits, palettesFor, WARDROBE_CONFIG, withoutArea } from "@avoria/game-config";
import dynamic from "next/dynamic";
import { useState } from "react";
import { PaletteRow } from "../../wardrobe/Wardrobe";
import { presetOutfit, wearItem, wornPreset } from "../../wardrobe/outfit-state";
import { SceneBoundary } from "./SceneBoundary";
import styles from "./tryout.module.css";

const Preview = dynamic(() => import("../../../app/create/Preview"), {
  ssr: false,
  loading: () => <p className={styles.loading} role="status">Đang mở gương…</p>,
});

const FIRST = { nu: "ngan-ha", nam: "hac-van" } as const;
const TABS = { preset: "Cả bộ", hair: "Tóc", top: "Áo", bottom: "Quần, váy", dress: "Đầm", shoes: "Giày", accessory: "Phụ kiện" } as const;
type Tab = keyof typeof TABS;

/** Phòng thử đồ: dùng đúng tủ đồ và luật phối của game, không lưu và không mua. */
export function ClothesTry() {
  const [outfit, setOutfit] = useState(() => presetOutfit(FIRST.nu, WARDROBE_CONFIG));
  const [tab, setTab] = useState<Tab>("preset");
  const [live, setLive] = useState(false);
  const [waving, setWaving] = useState(false);
  const [note, setNote] = useState("");
  const { body } = outfit;
  const inTab = (id: Tab) => Object.entries(WARDROBE_CONFIG.items).filter(([, item]) => item.slot === id && item.bodies.includes(body) && !item.presetOnly);
  const choices = tab === "preset"
    ? Object.entries(WARDROBE_CONFIG.presets).filter(([, preset]) => preset.body === body)
    : inTab(tab);
  const bundle = wornPreset(outfit, WARDROBE_CONFIG);

  function pick(code: string) {
    setLive(true);
    setNote("");
    if (tab === "preset") return setOutfit(presetOutfit(code, WARDROBE_CONFIG));
    const catalog = CATALOG[body === "nu" ? "Nữ" : "Nam"]!;
    if (!outfit.items.includes(code) && !fits(catalog, withoutArea(outfit.items, code), code))
      return setNote("Món này không hợp tóc hoặc áo đang mặc.");
    setOutfit(wearItem(outfit, code, WARDROBE_CONFIG));
  }
  function change(next: keyof typeof FIRST) {
    setOutfit(presetOutfit(FIRST[next], WARDROBE_CONFIG));
    setTab("preset");
    setNote("");
  }

  return (
    <div className={styles.clothes}>
      <div className={styles.mirror}>
        {live ? (
          <>
            <SceneBoundary message="Máy này chưa mở được phòng thử đồ 3D.">
              <Preview
                preset={{ id: "outfit", colors: { top: "", bottom: "", hair: "" }, clip: waving ? "waving" : "idle", outfit }}
                view={[1.1, 1.3, 3.1, 0, 0.88, 0]}
                orbit
                height={520}
              />
            </SceneBoundary>
            <button type="button" className={styles.wave} aria-pressed={waving} onClick={() => setWaving(!waving)}>
              {waving ? "Đứng yên" : "Vẫy tay"}
            </button>
          </>
        ) : (
          <>
            <img src="/images/landing/shot-tiem-may.webp" alt="Mặc đầm dạ hội trong Tiệm May Chị Lan" loading="lazy" decoding="async" />
            <button type="button" className={styles.start} onClick={() => setLive(true)}>Mở phòng thử đồ</button>
          </>
        )}
      </div>
      <div className={styles.rack}>
        <div className={styles.bodies} role="group" aria-label="Nhân vật">
          <button type="button" aria-pressed={body === "nu"} onClick={() => change("nu")}>Bạn nữ</button>
          <button type="button" aria-pressed={body === "nam"} onClick={() => change("nam")}>Bạn nam</button>
        </div>
        <div className={styles.kinds} role="group" aria-label="Loại đồ">
          {(Object.keys(TABS) as Tab[]).filter((id) => id === "preset" || inTab(id).length > 0).map((id) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>{TABS[id]}</button>
          ))}
        </div>
        <ul className={styles.wear}>
          {choices.map(([code, { name }]) => (
            <li key={code}>
              <button type="button" aria-pressed={tab === "preset" ? bundle === code : outfit.items.includes(code)} onClick={() => pick(code)}>
                <img src={`/images/wardrobe/${body}/${code}.webp`} alt="" width={192} height={192} loading="lazy" decoding="async" />
                {name}
              </button>
            </li>
          ))}
        </ul>
        {live && outfit.items
          .filter((code) => WARDROBE_CONFIG.items[code]?.slot === tab && palettesFor(code).length > 1)
          .map((code) => (
            <PaletteRow
              key={code}
              outfit={outfit}
              item={code}
              name={WARDROBE_CONFIG.items[code]!.name}
              onPick={(id) => setOutfit({ ...outfit, colors: { ...outfit.colors, [code]: id } })}
            />
          ))}
        <p className={styles.note} role="status">{note || (live ? "Kéo để xoay nhân vật." : "Bấm một món để mặc thử.")}</p>
      </div>
    </div>
  );
}
