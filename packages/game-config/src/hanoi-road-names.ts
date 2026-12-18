import { HANOI_DISTRICT, hanoiDistrict } from "./hanoi-districts";
import { HANOI_MAP, type HanoiMap, type HanoiPoint } from "./hanoi-map";
import { isHanoiAlley, isPedestrianPath, roadWidth } from "./hanoi-roads";

const ALLEY_LOCATION_MARGIN = 1;
const DISTRICT_LABEL = {
  [HANOI_DISTRICT.OLD_QUARTER]: "Phố cổ",
  [HANOI_DISTRICT.LAKESIDE]: "Ven hồ Hoàn Kiếm",
  [HANOI_DISTRICT.CATHEDRAL]: "Khu Nhà Thờ Lớn",
  [HANOI_DISTRICT.TRANG_TIEN]: "Tràng Tiền",
  [HANOI_DISTRICT.FRENCH_EAST]: "Khu phố Pháp",
} as const;

export function createHanoiRoadNames(roads: HanoiMap["roads"]) {
  const segments = roads.flatMap((road) => {
    if (!road.name?.trim()) return [];
    const alley = isHanoiAlley(road.kind);
    if (!alley && isPedestrianPath(road.kind)) return [];
    const reach = roadWidth(road.kind) / 2 + ALLEY_LOCATION_MARGIN;
    const region =
      DISTRICT_LABEL[
        hanoiDistrict({
          id: road.id,
          outline: road.line,
          street: road.name,
        })
      ];
    return road.line.slice(1).flatMap((b, i) => {
      const a = road.line[i]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lengthSquared = dx * dx + dy * dy;
      return lengthSquared > 0
        ? [{ name: road.name!, region, a, dx, dy, lengthSquared, alley, reach }]
        : [];
    });
  });

  return (p: HanoiPoint) => {
    let closestStreet = Infinity;
    let closestAlley = Infinity;
    let streetName: string | undefined;
    let alleyName: string | undefined;
    for (const {
      a,
      dx,
      dy,
      lengthSquared,
      name,
      region,
      alley,
      reach,
    } of segments) {
      const x = p.x - a.x;
      const y = p.y - a.y;
      const t = Math.max(0, Math.min(1, (x * dx + y * dy) / lengthSquared));
      const distance = (x - dx * t) ** 2 + (y - dy * t) ** 2;
      if (alley) {
        if (distance <= reach ** 2 && distance < closestAlley) {
          closestAlley = distance;
          alleyName = `${name} · ${region}`;
        }
      } else if (distance < closestStreet) {
        closestStreet = distance;
        streetName = name;
      }
    }
    return alleyName ?? streetName;
  };
}

let roadNames: ReturnType<typeof createHanoiRoadNames> | undefined;
export const hanoiRoadNameAt = (p: HanoiPoint) =>
  (roadNames ??= createHanoiRoadNames(HANOI_MAP.roads))(p);
