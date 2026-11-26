import type { HanoiMap } from "./hanoi-map";

export const HANOI_ONEWAY_KEEP: ReadonlySet<string> = new Set([
  "Phố Đinh Tiên Hoàng",
  "Phố Lê Thái Tổ",
  "Phố Hàng Bài",
  "Phố Bà Triệu",
  "Phố Ngô Quyền",
  "Phố Quang Trung",
]);

export function hanoiOneway({ kind, name, oneway }: HanoiMap["roads"][number]) {
  return name && HANOI_ONEWAY_KEEP.has(name) && !isPedestrianPath(kind)
    ? oneway ?? 0
    : 0;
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
