import {
  CITY_NAVIGATION_POIS,
  type PoiDef,
} from "@avoria/game-config";

/** Số ghim tối đa của một lộ trình nối tiếp (UPG-11). */
export const MAX_CITY_STOPS = 3;
const STORAGE_KEY = "avoria.city.stops";
const EMPTY: PoiDef[] = [];

type StopStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Ghim thêm một điểm vào cuối lộ trình; đã có hoặc đủ ghim thì giữ nguyên. */
export function addCityStop(stops: readonly PoiDef[], poi: PoiDef): PoiDef[] {
  if (stops.length >= MAX_CITY_STOPS || stops.some((stop) => stop.code === poi.code))
    return stops as PoiDef[];
  return [...stops, poi];
}

export function removeCityStop(stops: readonly PoiDef[], code: string): PoiDef[] {
  const next = stops.filter((stop) => stop.code !== code);
  return next.length === stops.length ? (stops as PoiDef[]) : next;
}

/** Đọc ghim đã lưu: bỏ JSON hỏng, mã lạ, mã trùng và phần vượt mức 3 ghim. */
export function parseCityStops(
  raw: string | null | undefined,
  pois: readonly PoiDef[] = CITY_NAVIGATION_POIS,
): PoiDef[] {
  if (!raw) return EMPTY;
  let codes: unknown;
  try {
    codes = JSON.parse(raw);
  } catch {
    return EMPTY;
  }
  if (!Array.isArray(codes)) return EMPTY;
  const seen = new Set<string>();
  const stops: PoiDef[] = [];
  for (const code of codes) {
    const poi = typeof code === "string" ? pois.find((p) => p.code === code) : undefined;
    if (poi && !seen.has(poi.code)) {
      seen.add(poi.code);
      stops.push(poi);
    }
  }
  return stops.length ? stops.slice(0, MAX_CITY_STOPS) : EMPTY;
}

export function loadCityStops(storage: StopStorage | undefined): PoiDef[] {
  if (!storage) return EMPTY;
  try {
    return parseCityStops(storage.getItem(STORAGE_KEY));
  } catch {
    return EMPTY;
  }
}

export function saveCityStops(storage: StopStorage | undefined, stops: readonly PoiDef[]) {
  if (!storage) return;
  try {
    if (stops.length)
      storage.setItem(STORAGE_KEY, JSON.stringify(stops.map((stop) => stop.code)));
    else storage.removeItem(STORAGE_KEY);
  } catch {
    // Trình duyệt chặn lưu: giữ ghim trong phiên hiện tại.
  }
}

export interface NavSnapshot {
  code: string | null;
  inCity: boolean;
}

/**
 * Ghim chặng luôn đi cùng đích dẫn đường. Khi đích lệch khỏi chặng đầu:
 * "resume" = vừa vào phố với lộ trình đã ghim mà chưa có đích, dẫn tiếp chặng đầu;
 * "clear" = đích bị đổi hoặc bị hủy ở nơi khác (điện thoại, đơn Crab, việc làm), bỏ cả lộ trình.
 */
export function reconcileCityStops(
  before: NavSnapshot | null,
  now: NavSnapshot,
  stops: readonly PoiDef[],
): "resume" | "clear" | null {
  if (!now.inCity || !stops.length || now.code === stops[0]!.code) return null;
  // Effect chạy lại mà đích và nơi ở không đổi thì không làm gì lần hai (StrictMode).
  if (before && before.code === now.code && before.inCity === now.inCity) return null;
  // Đang dẫn chặng đầu mà đích về null: người chơi hủy ở nơi khác, không phải mới vào phố.
  return now.code === null && before?.code !== stops[0]!.code ? "resume" : "clear";
}
