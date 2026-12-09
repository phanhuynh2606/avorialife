import type { HanoiMap } from "./hanoi-map";

export const HANOI_LAKESIDE_STREETS: ReadonlySet<string> = new Set([
  "Phố Đinh Tiên Hoàng",
  "Phố Lê Thái Tổ",
]);

// Each branch starts with its main parallel stretch, followed by its approaches.
export const HANOI_DIVIDED_ROADS = [
  { forward: [674, 707, 691], reverse: [677, 708, 709] }, // Lê Thái Tổ
  { forward: [685, 688, 689], reverse: [676, 704, 683] }, // Đinh Tiên Hoàng
] as const;
const dividedDirections = new Map<number, 1 | -1>();
for (const { forward, reverse } of HANOI_DIVIDED_ROADS) {
  for (const id of forward) dividedDirections.set(id, 1);
  for (const id of reverse) dividedDirections.set(id, -1);
}

export function hanoiOneway({ id, kind }: HanoiMap["roads"][number]) {
  return isPedestrianPath(kind) ? 0 : dividedDirections.get(id) ?? 0;
}

export function hanoiCarriagewayWidth(road: HanoiMap["roads"][number]) {
  return hanoiOneway(road) ? 8 : roadWidth(road.kind);
}

/** Tâm làn phải nằm giữa vạch tim và mép lòng đường. */
export function hanoiNavLaneOffset(road: HanoiMap["roads"][number]) {
  if (road.oneway || hanoiOneway(road) || isPedestrianPath(road.kind) || road.kind === "service")
    return 0;
  return roadWidth(road.kind) / 4;
}

export function isHanoiAlley(kind: string) {
  return kind === "ngo" || kind === "ngach";
}

export function isPedestrianPath(kind: string) {
  return isHanoiAlley(kind) || ["footway", "path", "steps", "cycleway"].includes(kind);
}

/** Bề rộng lòng đường (m) theo cấp OSM — khớp ROAD_W trong scripts/hanoi-frontage.py. Phố lớn đủ 2 chiều, mỗi chiều 1–2 làn. */
export function roadWidth(kind: string) {
  if (kind === "ngo") return 3;
  if (kind === "ngach") return 2;
  if (isPedestrianPath(kind)) return 1.8;
  if (kind === "primary" || kind === "trunk" || kind === "motorway") return 12;
  if (kind === "secondary") return 10;
  if (kind === "tertiary") return 8;
  return kind === "service" ? 3 : 5;
}
