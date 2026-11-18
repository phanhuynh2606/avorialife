import {
  CITY_DISTRICTS,
  LEGACY_CITY,
  type BuildingDef,
  type PoiDef,
} from "@avoria/game-config";

const { POIS, zoneAt } = LEGACY_CITY;

// Lô giữ nguyên mặt bằng; chỉ chọn mẫu mặt tiền trong bản thử.
export const WEST_GATE_HOUSES = [
  { x: 6, y: 114, style: "balcony" },
  { x: 32, y: 114, style: "porch" },
  { x: 45, y: 114, style: "shutters" },
  { x: 60, y: 114, style: "balcony" },
  { x: 32, y: 144, style: "porch" },
  { x: 45, y: 144, style: "shutters" },
  { x: 60, y: 144, style: "porch" },
] as const;

export type HouseFrontage = (typeof WEST_GATE_HOUSES)[number]["style"];

const HOUSE_PALETTES = {
  residential: ["wallCream", "wallYellow", "wallWhite"],
  market: ["wallYellow", "wallBrick", "wallCream"],
  commercial: ["wallWhite", "wallMint", "wallCream"],
  riverside: ["wallMint", "wallCream", "wallBrick"],
} as const;

export function planPreviewHouses({ rect, face }: BuildingDef) {
  const frontageWidth = face === "e" || face === "w" ? rect.h : rect.w;
  const lotDepth = face === "e" || face === "w" ? rect.w : rect.h;
  const center = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
  const district =
    CITY_DISTRICTS.find(
      ({ rect: area }) =>
        center.x >= area.x &&
        center.x < area.x + area.w &&
        center.y >= area.y &&
        center.y < area.y + area.h,
    )?.character ?? "residential";
  const override = WEST_GATE_HOUSES.find(
    ({ x, y }) => x === rect.x && y === rect.y,
  )?.style;
  const palette = HOUSE_PALETTES[district];
  const count = Math.max(1, Math.round(frontageWidth / 4.8));
  const width = frontageWidth / count;
  const seed = Math.abs(Math.round(rect.x * 13 + rect.y * 7));
  const styles: readonly HouseFrontage[] =
    district === "commercial"
      ? ["shutters", "balcony", "shutters"]
      : district === "market"
        ? ["porch", "shutters", "balcony"]
        : ["porch", "shutters", "porch", "balcony"];

  return Array.from({ length: count }, (_, index) => {
    const frontage = override ?? styles[(seed + index) % styles.length]!;
    return {
      x: -frontageWidth / 2 + width * index,
      width,
      depth: lotDepth - 2,
      frontage,
      floors: frontage === "porch" ? 1 : 2,
      wall: palette[(seed + index) % palette.length]!,
      roof:
        district === "commercial" && frontage === "shutters" ? "flat" : "tile",
    } as const;
  });
}

// Prototype coordinates on the existing city map, in metres.
export const CITY_LAYOUT_PREVIEW = [
  {
    id: "tay",
    name: "Cổng Tây",
    gate: { x: 20, y: 148 },
    spawn: { x: 20, y: 143 },
    seedShop: { x: 19, y: 134 },
    seedStall: { x: 19, y: 137 },
    produceStand: { x: 10, y: 132 },
    produceStall: { x: 10, y: 135 },
    court: { x: 13, y: 140, w: 14, h: 15 },
  },
  {
    id: "xom-vuon",
    name: "Cổng Xóm Vườn",
    gate: { x: 200, y: 152 },
    spawn: { x: 200, y: 140 },
    seedShop: { x: 180, y: 134 },
    seedStall: { x: 180, y: 131 },
    produceStand: { x: 230, y: 140 },
  },
  {
    id: "cong-vien",
    name: "Cổng Công Viên",
    gate: { x: 365, y: 91 },
    spawn: { x: 365, y: 96 },
    seedShop: { x: 370, y: 96 },
    seedStall: { x: 370, y: 93 },
    produceStand: { x: 359, y: 96 },
    produceStall: { x: 359, y: 93 },
    court: { x: 358, y: 82, w: 14, h: 16 },
  },
  {
    id: "ven-song",
    name: "Cổng Ven Sông",
    gate: { x: 552, y: 149 },
    spawn: { x: 552, y: 144 },
    seedShop: { x: 557, y: 131 },
    seedStall: { x: 557, y: 128 },
    produceStand: { x: 557, y: 139 },
    produceStall: { x: 557, y: 136 },
    court: { x: 545, y: 141, w: 14, h: 14 },
  },
] as const;

export const CITY_PREVIEW_COMMON = [
  {
    name: "Chợ và dịch vụ",
    codes: ["cho_troi", "thu_y", "tiem_tien_loi", "tiem_may", "tiem_xe_dap"],
  },
  {
    name: "Văn hóa và vui chơi",
    codes: [
      "nha_van_hoa",
      "tra_da_ba_tu",
      "quang_truong",
      "khu_tro_choi",
      "quan_an_vat",
    ],
  },
  {
    name: "Công viên và ven sông",
    codes: ["cong_vien", "khu_cau_ca"],
  },
] as const;

export const AVORIA_CITY_PREVIEW = {
  id: "avoria",
  name: "Thành phố Avoria",
  common: CITY_PREVIEW_COMMON.map(({ name, codes }) => ({
    name,
    pois: codes.map((code) => POIS.find((poi) => poi.code === code)!),
  })),
  entrances: CITY_LAYOUT_PREVIEW.map((cluster) => {
    const points = [
      ["gate", cluster.name, cluster.gate],
      ["seeds", "Quầy hạt giống", cluster.seedShop],
      ["produce", "Thu mua nông sản", cluster.produceStand],
    ] as const;
    return {
      ...cluster,
      pois: points.map(([type, name, at]): PoiDef => ({
        code: `avoria:${cluster.id}:${type}`,
        name,
        at,
        zoneId: zoneAt(at)!,
        minLevel: 1,
        radius: 3,
      })),
    };
  }),
};
