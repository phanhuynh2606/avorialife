export function isPedestrianPath(kind: string) {
  return ["footway", "path", "steps", "cycleway"].includes(kind);
}

/** Bề rộng lòng đường (m) theo cấp OSM — khớp ROAD_W trong scripts/hanoi-frontage.py. Phố lớn đủ 2 chiều, mỗi chiều 1–2 làn. */
export function roadWidth(kind: string) {
  if (isPedestrianPath(kind)) return 1.8;
  if (kind === "primary" || kind === "trunk" || kind === "motorway") return 12;
  if (kind === "secondary") return 10;
  if (kind === "tertiary") return 8;
  return kind === "service" ? 3 : 5;
}
