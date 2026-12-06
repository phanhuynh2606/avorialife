import { HANOI_DISTRICT, hanoiDistrict } from "./hanoi-districts";
import type { HanoiPolygon as Polygon } from "./hanoi-map";

export const SALON_LOT_ID = 726;
export const BIKE_SHOP_LOT_ID = 588;
export const TIEM_MAY_LOT_ID = 3246;
export const CHO_TROI_LOT_ID = 1950;
export const NHA_VAN_HOA_LOT_ID = 915;
export const VAN_PHONG_PHUONG_LOT_ID = 1400;
export const TRUNG_TAM_SAT_HACH_LOT_ID = 3254;
export const NPC_HOUSE_LOT_IDS = [
  TIEM_MAY_LOT_ID,
  CHO_TROI_LOT_ID,
  NHA_VAN_HOA_LOT_ID,
  VAN_PHONG_PHUONG_LOT_ID,
  SALON_LOT_ID,
  BIKE_SHOP_LOT_ID,
  TRUNG_TAM_SAT_HACH_LOT_ID,
] as const;
const NPC_HOUSE_LOT_SET = new Set<number>(NPC_HOUSE_LOT_IDS);

/** ID khối OSM của Tràng Tiền Plaza (góc Hàng Bài × Tràng Tiền): ẩn khối thô để dựng landmark riêng, giữ nguyên va chạm. */
export const TRANG_TIEN_PLAZA_BUILDING_ID = 535;
/** Các khối OSM phẳng đã được thay bằng công trình trọng điểm dựng riêng trong landmarks-extended.ts (ẩn khối thô, giữ va chạm). */
const EXTRA_LANDMARK_BUILDING_IDS = new Set([
  232, 237, 383, 509, 510, 514, 532, 534, 541, 1047,
]);
export const isLandmarkReplacedBuilding = (id: number) =>
  id === TRANG_TIEN_PLAZA_BUILDING_ID || EXTRA_LANDMARK_BUILDING_IDS.has(id);

export function proceduralBuildings(buildings: readonly Polygon[]) {
  // These snapshot footprints are rendered by the landmark/NPC GLBs/builders instead; lô nhà đinh dựng bằng nha-ong.ts.
  return buildings.filter(
    (h) =>
      !h.hidden3d &&
      !h.glb &&
      !isLandmarkReplacedBuilding(h.id) &&
      !NPC_HOUSE_LOT_SET.has(h.id) &&
      !isNhaOngLot(h) &&
      !isLabLot(h),
  );
}

/** Tắt: Phố cổ dựng bằng mặt tiền nhà ống facade-tube.ts (theo ảnh thật); bật: dùng lại bộ nhà lab Hàng Hành. */
const OLD_QUARTER_LAB_HOUSES = false;

/** Nhà mặt phố khu Phố cổ dựng bằng bộ nhà của lab Hàng Hành (old-quarter-lab.tsx) thay cho khối đùn + mặt tiền chung.
 * Giữ lô tiệm gội/tiệm xe vì có mô hình riêng. */
export function isLabLot(h: Polygon) {
  return (
    OLD_QUARTER_LAB_HOUSES &&
    h.front !== undefined &&
    !h.back &&
    !h.minHeight &&
    !h.glb &&
    !h.hidden3d &&
    h.id !== SALON_LOT_ID &&
    h.id !== BIKE_SHOP_LOT_ID &&
    h.id !== TRANG_TIEN_PLAZA_BUILDING_ID &&
    hanoiDistrict(h) === HANOI_DISTRICT.OLD_QUARTER
  );
}

/** Lô mặt phố buôn bán rộng 3,4–6 m được thay bằng căn nhà đinh "nhà ống phố cổ" (~20% số lô hợp lệ, cố định theo id).
 * Mỗi căn ~11,7k tam giác vẽ instanced: 20% ≈ 70 căn, trong tầm HOUSE_DISTANCE còn vài chục căn. */
export const NHA_ONG_SHARE = 0.2;
export function isNhaOngLot(h: Polygon) {
  if (NPC_HOUSE_LOT_SET.has(h.id)) return false;
  if (h.fill || h.inner || isLabLot(h)) return false;
  if (
    h.front === undefined ||
    h.back ||
    h.minHeight ||
    h.glb ||
    h.hidden3d ||
    !isOldQuarterSample(h)
  )
    return false;
  const a = h.outline[h.front]!,
    b = h.outline[h.front + 1]!;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  return len >= 3.4 && len <= 6 && houseHash(h, 9) < NHA_ONG_SHARE;
}

/** Băm ổn định theo id nhà + muối: mọi lựa chọn ngẫu nhiên của 1 căn giữ nguyên giữa các lần tải. */
export const houseHash = (h: Polygon, salt: number) =>
  ((Math.imul(h.id + 1 + salt * 7919, 2654435761) >>> 0) % 10000) / 10000;

/** Chỉ nhà lấp dùng mặt tiền chung có tầng trệt lùi vào. Nhà mặt phố theo khu có vách kín. */
export function isOpenShop(h: Polygon) {
  return (
    h.fill === true && isOldQuarterSample(h) && houseHash(h, 1) < 0.62 && (h.height ?? 0) >= 6
  );
}
export const OPEN_SHOP = { recess: 2.2, groundHeight: 3.3 } as const;

/** Cạnh mặt tiền + pháp tuyến ra phố (vòng CCW theo toạ độ bản đồ). */
export function frontFrame(h: Polygon) {
  const e = h.front ?? 0;
  const a = h.outline[e]!,
    b = h.outline[e + 1]!;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / len,
    uy = (b.y - a.y) / len;
  return { a, b, len, ux, uy, nx: uy, ny: -ux };
}

/** Nhà ống mặt phố mang biển hiệu cửa hàng: kiểu shophouse/gạch (phố buôn bán). */
export function isOldQuarterSample(house: Polygon) {
  return (
    !house.inner &&
    house.front !== undefined &&
    (house.style === 1 || house.style === 2 || house.style === 4)
  );
}

export function hasSimpleFacade(
  { inner, fill, street, back, front }: Polygon,
  alleyNames?: ReadonlySet<string>,
) {
  return Boolean(
    inner ||
    (back && front !== undefined) ||
    (fill && (!street || alleyNames?.has(street))),
  );
}

/** Footprint at street level, below the overhanging upper floor. */
export function groundFloorOutline(house: Polygon) {
  const { nx, ny } = frontFrame(house);
  const edge = house.front!;
  return house.outline.map((point, index) =>
    index === edge ||
    index === edge + 1 ||
    (edge === 0 && index === house.outline.length - 1)
      ? {
          x: point.x - nx * OPEN_SHOP.recess,
          y: point.y - ny * OPEN_SHOP.recess,
        }
      : point,
  );
}
