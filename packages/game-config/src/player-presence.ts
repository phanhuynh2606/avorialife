import { HANOI_DISTRICT, hanoiDistrictAt } from "./hanoi-districts";
import { fromHanoiWorld } from "./hanoi-world";
import { HANG_HANH } from "./hang-hanh";
import { INTERIORS } from "./interiors";
import { DRIVING_FORMER_B, DRIVING_GROUND } from "./driving-ground-layout";

export const CITY_PRESENCE_PREFIX = "presence:";
export const API_PRESENCE_PREFIX = "presence-api:";
export const PRESENCE_SAMPLE_PREFIX = "presence-sample:";
export const PRESENCE_SAMPLE_MS = 5 * 60_000;
export const PRESENCE_SAMPLE_TTL_SECONDS = 86_400;
// Vườn làm mới dữ liệu mỗi 30 giây khi tab hiện, chừa hai nhịp cho mạng chậm.
export const API_PRESENCE_TTL_SECONDS = 90;

const GARDEN = { id: "garden", name: "Vườn nhà", indoors: false };
const UNKNOWN_STREET = {
  id: "street",
  name: "Ngoài phố (chưa rõ khu)",
  indoors: false,
};
const UNKNOWN_INTERIOR = {
  id: "interior",
  name: "Trong nhà (chưa rõ nơi)",
  indoors: true,
};
const districts = {
  [HANOI_DISTRICT.OLD_QUARTER]: "Phố cổ",
  [HANOI_DISTRICT.LAKESIDE]: "Ven Hồ Hoàn Kiếm",
  [HANOI_DISTRICT.CATHEDRAL]: "Khu Nhà Thờ Lớn",
  [HANOI_DISTRICT.TRANG_TIEN]: "Khu Tràng Tiền",
  [HANOI_DISTRICT.FRENCH_EAST]: "Khu phố Pháp phía đông",
};
const interiorPlace = (id: string, name: string, kind: string) => ({
  id,
  name: id === DRIVING_FORMER_B.code ? `${name} (sân cũ)` : name,
  indoors: kind !== "street_district" && kind !== DRIVING_GROUND.kind,
});

export const PLAYER_PLACES = [
  GARDEN,
  ...Object.entries(districts).map(([id, name]) => ({
    id,
    name,
    indoors: false,
  })),
  ...Object.entries(INTERIORS)
    .filter(([id]) => id !== HANG_HANH)
    .map(([id, place]) => interiorPlace(id, place.name, place.kind)),
];

export function playerPlace(city: string | null, api: boolean) {
  if (city) {
    try {
      const p = JSON.parse(city) as {
        zoneId?: unknown;
        x?: unknown;
        y?: unknown;
        indoors?: unknown;
        interiorCode?: unknown;
      };
      if (p?.indoors === true) {
        const code = typeof p.interiorCode === "string" ? p.interiorCode : "";
        const place = Object.hasOwn(INTERIORS, code)
          ? INTERIORS[code]
          : undefined;
        return place
          ? interiorPlace(code, place.name, place.kind)
          : UNKNOWN_INTERIOR;
      }
      if (
        typeof p?.x === "number" &&
        typeof p.y === "number" &&
        Number.isFinite(p.x) &&
        Number.isFinite(p.y)
      ) {
        const id = hanoiDistrictAt(fromHanoiWorld({ x: p.x, y: p.y }));
        return { id, name: districts[id], indoors: false };
      }
      if (typeof p?.zoneId === "string" && p.zoneId) return UNKNOWN_STREET;
    } catch {
      // Redis có thể còn dữ liệu phiên cũ đã hỏng.
    }
  }
  return api ? GARDEN : null;
}

export function summarizePresence(entries: ReadonlyMap<string, string>) {
  const places = new Map(
    PLAYER_PLACES.map((place) => [place.id, { ...place, online: 0 }]),
  );
  let total = 0;
  let indoors = 0;
  const count = (place: ReturnType<typeof playerPlace>) => {
    if (!place) return;
    total++;
    if (place.indoors) indoors++;
    const current = places.get(place.id);
    if (current) current.online++;
    else places.set(place.id, { ...place, online: 1 });
  };
  for (const [key, value] of entries) {
    if (key.startsWith(CITY_PRESENCE_PREFIX)) count(playerPlace(value, false));
  }
  for (const key of entries.keys()) {
    if (key.startsWith(API_PRESENCE_PREFIX)) {
      const id = key.slice(API_PRESENCE_PREFIX.length);
      const city = entries.get(CITY_PRESENCE_PREFIX + id);
      if (!playerPlace(city ?? null, false)) count(GARDEN);
    }
  }
  return { total, indoors, places: [...places.values()] };
}
