// Cảnh trong nhà (showroom…): toạ độ riêng của phòng, gốc góc trong-trái, x sang phải, y hướng ra cửa (= +z trong 3D).
// Realtime coi mỗi phòng là 1 vùng "in:<mã>"; presence vẫn ghi chỗ cửa ngoài phố để API kiểm "đứng gần" như cũ.
import type { MinigameCode } from "./minigame";
import type { Point, Rect } from "./world";

export interface InteriorSlot {
  /** Mã mẫu xe (VEHICLES). */
  car: string;
  x: number;
  y: number;
  /** Góc quay quanh trục đứng (rad); 0 = đầu xe hướng ra cửa. */
  yaw: number;
  /** Bục xoay có đèn riêng (xe Cao cấp/Huyền thoại). */
  spin?: boolean;
}

export interface InteriorZoneDef {
  name: string;
  /** Khung khu (thảm sàn + biển treo). */
  x: number;
  y: number;
  w: number;
  d: number;
  color: string;
}

interface InteriorBase {
  /** POI ngoài phố có cửa vào phòng này. */
  poi: string;
  name: string;
  w: number;
  d: number;
  /** Chỗ đứng khi vừa vào (sát cửa, quay vào trong). */
  spawn: Point;
  /** Vùng cửa ra: đứng trong bán kính r là ra phố. */
  door: Point & { r: number };
  /** Quầy lễ tân (NPC đứng sau): đứng gần bấm E mở bảng dịch vụ của POI. */
  counter: Point;
  zones: InteriorZoneDef[];
  /** Vật cản (bục xe, bàn, quầy, sofa) để đi không xuyên. */
  solids: Rect[];
}

export interface ShowroomDef extends InteriorBase {
  kind: "showroom";
  /** Sân khấu xe Cao cấp ở cuối phòng (cao hơn sàn, không bước lên). */
  stage: Rect;
  slots: InteriorSlot[];
}

/** Bàn chơi trong Cung Giải Trí: đứng gần bấm E mở sảnh với trò của bàn chọn sẵn. */
export interface GameTable {
  game: MinigameCode;
  x: number;
  y: number;
  /** board: bàn vuông 2 ghế · round: bàn tròn nỉ 4 ghế · big: bàn Tỷ Phú 6 ghế */
  kind: "board" | "round" | "big";
}

export interface GameHallDef extends InteriorBase {
  kind: "game_hall";
  tables: GameTable[];
}

export type InteriorDef = ShowroomDef | GameHallDef;

// Bục xe đặt chéo nên chắn hình vuông; bục tròn Huyền thoại có dây chắn rộng hơn
const POD = 5;
const LEGEND = 7;
const SLOTS: InteriorSlot[] = [
  // sân khấu Cao cấp cuối phòng, Coupe ở giữa
  { car: "sport", x: 13, y: 5.5, yaw: 0, spin: true },
  { car: "coupe", x: 22, y: 5.5, yaw: 0, spin: true },
  { car: "supercar", x: 31, y: 5.5, yaw: 0, spin: true },
  // Huyền thoại giữa phòng dưới đèn rọi
  { car: "classic", x: 22, y: 16, yaw: 0, spin: true },
  // Phổ thông bên trái, xe chéo nhìn ra lối đi
  { car: "car", x: 6.5, y: 14, yaw: 0.6 },
  { car: "jeep", x: 6.5, y: 21, yaw: 0.6 },
  { car: "muscle", x: 13.5, y: 17.5, yaw: 0.6 },
  // Sang trọng bên phải
  { car: "suv", x: 37.5, y: 14, yaw: -0.6 },
  { car: "sedan_ev", x: 37.5, y: 21, yaw: -0.6 },
];
const W = 44;
const D = 30;
const COUNTER = { x: 8, y: 26.5 };
const STAGE = { x: 7, y: 1, w: 30, h: 9 };

// Cung Giải Trí 40 × 30 m: Phòng Cờ trái, Sòng Bài phải, Sảnh Tỷ Phú giữa cuối, 2 góc trò vui hai bên
const HALL_TABLES: GameTable[] = [
  { game: "cotuong", x: 4.5, y: 14.5, kind: "board" },
  { game: "covua", x: 10.5, y: 14.5, kind: "board" },
  { game: "cothu", x: 4.5, y: 20.5, kind: "board" },
  { game: "caro", x: 10.5, y: 20.5, kind: "board" },
  { game: "tienlen", x: 29, y: 15, kind: "round" },
  { game: "tala", x: 35.5, y: 15, kind: "round" },
  { game: "sam", x: 32.2, y: 20.8, kind: "round" },
  { game: "typhu", x: 20, y: 5.5, kind: "big" },
  { game: "cangua", x: 4.5, y: 5, kind: "board" },
  { game: "oanquan", x: 9.5, y: 5, kind: "board" },
  { game: "bantau", x: 30.5, y: 5, kind: "board" },
  { game: "baucua", x: 35.5, y: 5, kind: "round" },
];
// nửa cạnh vật cản tính cả ghế quanh bàn
const TABLE_R = { board: 1.6, round: 2, big: 3.2 } as const;
const HALL_COUNTER = { x: 8, y: 27 };

export const INTERIORS: Record<string, InteriorDef> = {
  showroom_oto: {
    kind: "showroom",
    poi: "showroom_oto",
    name: "Showroom Ô Tô Anh Khoa",
    w: W,
    d: D,
    spawn: { x: 22, y: 28.2 },
    door: { x: 22, y: 29.5, r: 1.1 },
    counter: COUNTER,
    stage: STAGE,
    zones: [
      { name: "Cao cấp", x: STAGE.x, y: STAGE.y, w: STAGE.w, d: STAGE.h, color: "#2a2d33" },
      { name: "Phổ thông", x: 1.5, y: 11, w: 16, d: 13.5, color: "#d8cfc0" },
      { name: "Huyền thoại", x: 18.5, y: 12.5, w: LEGEND, d: LEGEND, color: "#7a1f24" },
      { name: "Sang trọng", x: 32, y: 11, w: 10.5, d: 13.5, color: "#c9b48a" },
    ],
    slots: SLOTS,
    solids: [
      STAGE,
      ...SLOTS.filter((s) => s.y > STAGE.y + STAGE.h).map((s) => {
        const r = (s.car === "classic" ? LEGEND : POD) / 2;
        return { x: s.x - r, y: s.y - r, w: r * 2, h: r * 2 };
      }),
      { x: COUNTER.x - 2.5, y: COUNTER.y - 0.6, w: 5, h: 1.2 },
      // góc chờ: 2 sofa + bàn trà
      { x: 33, y: 25.5, w: 3.6, h: 1 },
      { x: 37.5, y: 25.5, w: 3.6, h: 1 },
      { x: 35.6, y: 27.2, w: 1.8, h: 1 },
    ],
  },
  khu_tro_choi: {
    kind: "game_hall",
    poi: "khu_tro_choi",
    name: "Cung Giải Trí",
    w: 40,
    d: 30,
    spawn: { x: 20, y: 28.2 },
    door: { x: 20, y: 29.5, r: 1.1 },
    counter: HALL_COUNTER,
    zones: [
      { name: "Góc Gia Đình", x: 1.5, y: 1.5, w: 11.5, d: 8, color: "#e7c98f" },
      { name: "Sảnh Tỷ Phú", x: 14, y: 1, w: 12, d: 9.5, color: "#7a1f24" },
      { name: "Góc Vui", x: 27, y: 1.5, w: 11.5, d: 8, color: "#3f6fa0" },
      { name: "Phòng Cờ", x: 1.5, y: 11.5, w: 13, d: 12.5, color: "#8a5a34" },
      { name: "Sòng Bài", x: 25.5, y: 11.5, w: 13, d: 12.5, color: "#1f5a3c" },
    ],
    tables: HALL_TABLES,
    solids: [
      ...HALL_TABLES.map((t) => {
        const r = TABLE_R[t.kind];
        return { x: t.x - r, y: t.y - r, w: r * 2, h: r * 2 };
      }),
      { x: HALL_COUNTER.x - 2.5, y: HALL_COUNTER.y - 0.6, w: 5, h: 1.2 },
      { x: 30, y: 26.5, w: 3.6, h: 1 },
      { x: 34.5, y: 26.5, w: 3.6, h: 1 },
    ],
  },
};

export const interiorZone = (code: string) => `in:${code}`;
export const interiorOfZone = (zoneId: string | null | undefined) =>
  zoneId?.startsWith("in:") ? zoneId.slice(3) : null;

/** Thân người bán kính r đứng được ở p: trong phòng (chừa tường) và không chạm vật cản. */
export function interiorWalkable(code: string, p: Point, r = 0.3): boolean {
  const def = INTERIORS[code];
  if (!def) return false;
  if (p.x < r || p.y < r || p.x > def.w - r || p.y > def.d - r) return false;
  return !def.solids.some((s) => p.x > s.x - r && p.x < s.x + s.w + r && p.y > s.y - r && p.y < s.y + s.h + r);
}

export const nearInteriorDoor = (code: string, p: Point) => {
  const d = INTERIORS[code]?.door;
  return !!d && Math.hypot(p.x - d.x, p.y - d.y) <= d.r;
};
