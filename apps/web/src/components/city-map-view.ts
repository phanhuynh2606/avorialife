import { SHOP_SITES, RETAIL_POI, JOB_CENTER, CITY_MAP_POIS, FISHING_CONFIG, distance, findCityNavigationRoute, FUEL_STATIONS, HANG_HANH, LY_THAI_TO_PARK, PARK_POI_CODE, WORLD_CONFIG, ZONES, jobAt, type PoiDef, type Point } from "@avoria/game-config";

const MAP_MOVE_DEAD_ZONE = 0.12;
const MAP_ANGLE_DEAD_ZONE = 2;

interface MapRotation {
  at: Point;
  degrees: number;
}

export function advanceMapRotation(previous: MapRotation, at: Point, heading: number): MapRotation {
  if (Math.hypot(at.x - previous.at.x, at.y - previous.at.y) < MAP_MOVE_DEAD_ZONE) return previous;
  // Giữ góc liên tục qua ±180° để CSS nội suy theo đường ngắn.
  const rawDelta = heading * 180 / Math.PI - previous.degrees;
  const delta = rawDelta - 360 * Math.round(rawDelta / 360);
  return {
    at,
    degrees: Math.abs(delta) < MAP_ANGLE_DEAD_ZONE ? previous.degrees : previous.degrees + delta,
  };
}

export function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

/** Lề quanh thế giới (m) để ghim/ảnh công trình sát mép bản đồ không bị cắt khi lấp khung. */
export const MAP_PAD = 20;
/** Cỡ vùng bản đồ tính cả lề. */
export const MAP_W = WORLD_CONFIG.width + MAP_PAD * 2;
export const MAP_H = WORLD_CONFIG.height + MAP_PAD * 2;

/** Bản đồ thế giới dọc, khung ngang: zoom để "Toàn khu" lấp đủ bề ngang (rồi bám theo tâm) thay vì để trống 2 bên. */
export const fitWidthZoom = (aspect: number) => Math.max(MAP_W, MAP_H * aspect) / MAP_W;

export type MapMode = "all" | "near";

export function computeViewBox(
  centerX: number,
  centerY: number,
  zoom: number,
  aspect: number,
) {
  const safeAspect = Math.max(0.6, aspect);
  const vw = Math.max(MAP_W, MAP_H * safeAspect) / zoom;
  const vh = vw / safeAspect;
  const { x: left, y: top } = WORLD_CONFIG.origin;
  const x =
    vw >= MAP_W
      ? left + WORLD_CONFIG.width / 2 - vw / 2
      : clamp(centerX - vw / 2, left - MAP_PAD, left + WORLD_CONFIG.width + MAP_PAD - vw);
  const y =
    vh >= MAP_H
      ? top + WORLD_CONFIG.height / 2 - vh / 2
      : clamp(centerY - vh / 2, top - MAP_PAD, top + WORLD_CONFIG.height + MAP_PAD - vh);
  return { x, y, vw, vh };
}

export function computeDestinationPin(
  viewBox: ReturnType<typeof computeViewBox>,
  player: Point,
  destination: Point,
  degrees: number,
  inset: Point,
) {
  const { x, y, vw, vh } = viewBox;
  const center = { x: x + vw / 2, y: y + vh / 2 };
  const angle = degrees * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const rotate = (p: Point) => ({
    x: center.x + (p.x - center.x) * cos - (p.y - center.y) * sin,
    y: center.y + (p.x - center.x) * sin + (p.y - center.y) * cos,
  });
  const at = rotate(destination);
  const left = x + inset.x, right = x + vw - inset.x;
  const top = y + inset.y, bottom = y + vh - inset.y;
  if (at.x >= left && at.x <= right && at.y >= top && at.y <= bottom) return { at, edge: false };

  // Cắt tia từ người chơi vào viền sau khi xoay quanh tâm khung.
  const start = rotate(player);
  const px = clamp(start.x, left, right), py = clamp(start.y, top, bottom);
  const dx = at.x - px, dy = at.y - py;
  const t = Math.min(
    dx === 0 ? Infinity : ((dx > 0 ? right : left) - px) / dx,
    dy === 0 ? Infinity : ((dy > 0 ? bottom : top) - py) / dy,
  );
  return { at: { x: px + t * dx, y: py + t * dy }, edge: true };
}

/** Bỏ dấu + chữ thường để gõ "ba tu" vẫn ra "Bà Tư". */
export function foldVi(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();
}

export function matchesMapSearch(poi: PoiDef, foldedQuery: string, npcName = "", jobName = "") {
  return [poi.name, jobName, npcName, ZONES[poi.zoneId].name].some((name) =>
    foldVi(name).includes(foldedQuery),
  );
}

const SCALE_STEPS_M = [20, 50, 100, 200, 500, 1000, 2000, 5000];
/** Thước tỉ lệ: mốc mét tròn lớn nhất mà vẽ ra không dài quá `maxPx`. */
export function scaleBar(metersPerPx: number, maxPx: number) {
  const meters = [...SCALE_STEPS_M].reverse().find((m) => m / metersPerPx <= maxPx) ?? SCALE_STEPS_M[0]!;
  return { meters, px: meters / metersPerPx };
}

export type MapFilter = "all" | "shop" | "rest" | "service" | "jobs";

function poiIconCode(code: string) {
  if (SHOP_SITES.some(s=>s.code===code)) return RETAIL_POI;
  if (code === JOB_CENTER) return "van_phong_phuong";
  if (code === FISHING_CONFIG.eastPoi) return FISHING_CONFIG.poi;
  if (code === LY_THAI_TO_PARK.code) return PARK_POI_CODE;
  return code;
}

/** Ảnh 2D isometric dùng chung trên Bản đồ, iPhone và Thẻ công trình (khớp 1:1 với `/icons/poi/<code>.webp`). */
export const POI_IMAGES: Record<string, string> = Object.fromEntries(
  // Cây xăng / trạm sạc chưa có ảnh riêng: dùng chấm màu
  CITY_MAP_POIS.filter((p) => !(p.code in FUEL_STATIONS) && p.code !== HANG_HANH).map((p) => [
    p.code, `/icons/poi/${poiIconCode(p.code)}.webp`,
  ]),
);

const SHOP_POIS = new Set([
  "tram_thu_mua",
  "tiem_tien_loi",
  "tiem_hat_giong",
  "cho_troi",
  "tiem_may",
  "tiem_xe_dap",
  "showroom_oto",
]);
const REST_POIS = new Set([
  "tra_da_ba_tu",
  PARK_POI_CODE,
  LY_THAI_TO_PARK.code,
  "quan_an_vat",
  FISHING_CONFIG.poi,
  FISHING_CONFIG.eastPoi,
]);

export function poiCategory(code: string): Exclude<MapFilter, "all" | "jobs"> {
  if (SHOP_POIS.has(code)) return "shop";
  if (REST_POIS.has(code)) return "rest";
  return "service";
}

export function matchesMapFilter(code: string, filter: MapFilter) {
  return filter === "all" || (filter === "jobs" ? SHOP_SITES.some(s=>s.code===code) || code === JOB_CENTER || code === RETAIL_POI || jobAt(code) !== null : poiCategory(code) === filter);
}

export function poiPinColor(code: string) {
  if (code === "cong_xom_vuon" || code.endsWith(":gate")) return "#58c44a";
  if (code.endsWith(":seeds") || code.endsWith(":produce")) return "#f2a93b";
  const cat = poiCategory(code);
  if (cat === "shop") return "#f2a93b";
  if (cat === "rest") return "#46b6c9";
  return "#a882eb";
}


/** Icon tròn 2D (sinh bằng GPT Image, `/icons/map/`) cho chỗ không vẽ ảnh công trình: minimap, cây xăng/trạm sạc. */
export function mapIcon(code: string) {
  // Điểm khám phá không có icon riêng: dùng chung ghim huy hiệu của Sổ khám phá.
  if (code.startsWith("discovery_") || code === "walking_street") return "/icons/hud/ui_map_pin_medal.webp";
  const base = code.split(":").pop()!;
  const key =
    base === "gate" ? "cong_xom_vuon"
    : base === "seeds" ? "tiem_hat_giong"
    : base === "produce" ? "tram_thu_mua"
    : base.startsWith("cay_xang") ? "cay_xang"
    : base.startsWith("tram_sac") ? "tram_sac"
    : poiIconCode(base);
  return `/icons/map/${key}.webp`;
}

// Lệch dưới mức này coi như tuyến đã chạm điểm dừng.
const STOP_JOIN_M = 1;

/** Tuyến tới một điểm dừng cố định (vòng Crab). Tuyến lái xe chỉ bám lòng đường nên dừng ở mép phố;
 * nối thêm đoạn đi được từ đó vào tận điểm dừng trong sân để số mét khớp vòng thật. */
export function routeToStop(from: Point, stop: Point, driving: boolean): Point[] {
  const route = findCityNavigationRoute(from, stop, driving);
  const end = route.at(-1);
  if (!end || distance(end, stop) <= STOP_JOIN_M) return route;
  const tail = findCityNavigationRoute(end, stop, false);
  return [...route, ...(tail.length ? tail.slice(1) : [stop])];
}
