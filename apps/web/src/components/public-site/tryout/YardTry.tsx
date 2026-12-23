"use client";

import { createGameBridge, type DecorView, type GameBridge } from "@avoria/game-client/bridge";
import { DECOR_CONFIG, decorPlaceError, decorRect, HOME_CONFIG } from "@avoria/game-config";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { ItemIcon } from "../../ItemIcon";
import { SceneBoundary } from "./SceneBoundary";
import styles from "./tryout.module.css";

const YardScene = dynamic(() => import("./YardScene"), {
  ssr: false,
  loading: () => <p className={styles.building} role="status">Đang dựng nhà…</p>,
});

const HOUSES = [
  { level: 1, name: "Nhà tranh vách đất", about: "Có ngay lúc mới vào chơi." },
  { level: 2, name: "Nhà ngói ba gian", about: "Thêm hiên cột gỗ, sân gạch và rương chứa đồ." },
  { level: 3, name: "Nhà hai tầng", about: "Thêm ban công hoa giấy và chái bếp." },
] as const;
type Level = (typeof HOUSES)[number]["level"];

type Spot = [code: string, x: number, z: number];
const FIRST: Spot[] = [["decor_trau_da", 2, -4], ["decor_ech_hoa_sen", 3, -5], ["decor_dai_phun", 4, -7]];
// Tượng thấp đứng trước, giàn và chòi cao lùi ra sau để không che nhau.
const FULL: Spot[] = [
  ...FIRST,
  ["decor_nghe_da", 4, -3], ["decor_ga_trong", 5, -3], ["decor_rua_doi_hac", 4, -5], ["decor_voi_gom", 5, -5],
  ["decor_chum_sung", 2, -5], ["decor_bon_hoa", 2, -6], ["decor_xe_hoa", 2, -7], ["decor_ho_koi", 2, -8],
  ["decor_den_da", 5, -8], ["decor_xich_du", 2, -10], ["decor_gieng", 4, -10], ["decor_choi_la", 2, -12],
  ["decor_gian_thien_ly", 4, -12], ["decor_coi_gio", 2, -13], ["decor_non_bo", 4, -13],
];
const place = (spots: Spot[]): DecorView[] => spots.map(([itemCode, x, z]) => ({ id: itemCode, itemCode, x, z, rot: 0 }));

/** Bấm hụt mép lưới thì nhích sang ô sát bên. */
const NEARBY = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1], [-2, 0], [2, 0]] as const;

const xu = (amount: number) => `${amount.toLocaleString("vi-VN")} Xu`;
const itemNote = (code: string) => {
  const { name, priceXu, unlockLevel } = DECOR_CONFIG.items[code]!;
  return priceXu ? `${name}: ${xu(priceXu)}, mở ở cấp ${unlockLevel}.` : `${name}: quà nhiệm vụ hoặc sự kiện.`;
};

/** Khách đổi cấp nhà, đổi ngày đêm và đặt đồ vào sân bằng đúng cảnh 3D và luật đặt của game. */
export function YardTry() {
  const [level, setLevel] = useState<Level>(3);
  const [night, setNight] = useState(false);
  const [live, setLive] = useState(false);
  const [light, setLight] = useState(false);
  const [bridge] = useState<GameBridge>(createGameBridge);
  const nextId = useRef(0);
  const [items, setItems] = useState(() => place(FIRST));
  const [holding, setHolding] = useState<Pick<DecorView, "itemCode" | "rot"> | null>(null);
  const [note, setNote] = useState("Chọn một món bên dưới rồi bấm vào ô sáng trên sân.");
  const house = HOUSES[level - 1]!;
  const upgrade = HOME_CONFIG.houseLevels.find((entry) => entry.level === level);

  useEffect(() => {
    bridge.send({ type: "setDecor", items, edit: holding });
  }, [bridge, items, holding, live]);

  useEffect(() => bridge.onEvent((event) => {
    if (event.type === "decorSelect") {
      const piece = items.find((item) => item.id === event.id);
      if (!piece || holding) return;
      setItems(items.filter((item) => item !== piece));
      setHolding({ itemCode: piece.itemCode, rot: piece.rot });
      setNote(`Đang cầm ${DECOR_CONFIG.items[piece.itemCode]!.name}. Bấm chỗ mới để đặt lại.`);
    }
    if (event.type === "decorPick" && holding) {
      const { itemCode, rot } = holding;
      const rects = items.map((item) => decorRect(DECOR_CONFIG.items[item.itemCode]!, item.x, item.z, item.rot));
      if (items.length >= DECOR_CONFIG.maxPlaced) return setNote(`Sân đã đủ ${DECOR_CONFIG.maxPlaced} món.`);
      const spot = NEARBY.map(([dx, dz]) => ({ x: event.x + dx, z: event.z + dz }))
        .find(({ x, z }) => !decorPlaceError(decorRect(DECOR_CONFIG.items[itemCode]!, x, z, rot), rects));
      if (!spot) return setNote("Chỗ này chật rồi, thử ô khác nhé.");
      setItems([...items, { id: String(nextId.current++), itemCode, ...spot, rot }]);
      setHolding(null);
      setNote(`Đã đặt ${DECOR_CONFIG.items[itemCode]!.name}. Bấm vào món đó nếu muốn dời.`);
    }
  }), [bridge, items, holding]);

  function open() {
    setLight(window.matchMedia("(pointer: coarse)").matches);
    setLive(true);
  }
  function hold(itemCode: string) {
    open();
    setHolding({ itemCode, rot: 0 });
    setNote(`${itemNote(itemCode)} Bấm vào ô sáng trên sân để đặt.`);
  }
  function arrange(spots: Spot[], message: string) {
    open();
    setHolding(null);
    setItems(place(spots));
    setNote(message);
  }

  return (
    <div className={styles.yard}>
      <div className={styles.yardStage}>
        <img
          src={`/images/landing/shot-nha-${level}.webp`}
          srcSet={`/images/landing/shot-nha-${level}-sm.webp 960w, /images/landing/shot-nha-${level}.webp 1920w`}
          sizes="100vw"
          alt={`${house.name} trong vườn, bên giếng nước`}
          width={1920}
          height={1080}
          loading="lazy"
          decoding="async"
        />
        {live ? (
          <SceneBoundary message="Máy này chưa mở được sân 3D.">
            <YardScene bridge={bridge} level={level} night={night} light={light} />
          </SceneBoundary>
        ) : (
          <button type="button" className={styles.start} onClick={open}>Bước vào sân 3D</button>
        )}
        <div className={styles.houseLevels} role="group" aria-label="Cấp nhà">
          {HOUSES.map((entry) => (
            <button key={entry.level} type="button" aria-pressed={entry.level === level} onClick={() => setLevel(entry.level)}>
              Cấp {entry.level}
            </button>
          ))}
        </div>
        {live && (
          <button type="button" className={styles.wave} onClick={() => setNight(!night)}>
            {night ? "Trời sáng" : "Trời tối"}
          </button>
        )}
      </div>
      <div className={styles.yardTools}>
        <p className={styles.note} role="status">{note}</p>
        <div>
          {holding ? (
            <>
              <button type="button" onClick={() => setHolding({ ...holding, rot: (holding.rot + 1) % 4 })}>Xoay món</button>
              <button type="button" onClick={() => { setHolding(null); setNote("Đã cất lại vào kho."); }}>Cất đi</button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => arrange(FULL, "Đã bày kín sân. Kéo để ngắm quanh nhà.")}>Bày giúp tôi</button>
              <button type="button" onClick={() => arrange([], "Sân trống rồi, bày lại theo ý bạn nhé.")}>Dọn sân</button>
            </>
          )}
        </div>
      </div>
      <div className={styles.yardInfo}>
        <h3>{house.name}</h3>
        <p>
          {house.about}
          {upgrade && ` Xây từ cấp ${upgrade.unlockLevel}, tốn ${xu(upgrade.costXu)}, ${upgrade.buildMinutes / 60} giờ là xong.`}
        </p>
      </div>
      <ul className={styles.decor} aria-label={`${Object.keys(DECOR_CONFIG.items).length} món trang trí`}>
        {Object.entries(DECOR_CONFIG.items).reverse().map(([code, item]) => (
          <li key={code}>
            <button type="button" aria-pressed={holding?.itemCode === code} onClick={() => hold(code)}>
              <ItemIcon code={code} size={84} />
              {item.name}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
