// Xuất vùng tránh từ dữ liệu đang dùng trong game-config; chạy sau khi build game-config.
const c = require("../packages/game-config/dist/index.js");
const { COURT_OBSTACLES, TREE_OBSTACLES } = require("../packages/game-config/dist/hanoi-layout.js");
const { isLandmarkReplacedBuilding, isOpenShop } = require("../packages/game-client/src/hanoi/hanoi-houses.ts");
const { writeFileSync } = require("node:fs");

if (process.argv[2] === "--preview") {
  writeFileSync(process.argv[3], `${JSON.stringify(c.HANOI_BASE_MAP)}\n`);
  return;
}

const landmarkIds = c.HANOI_BASE_MAP.buildings.filter(({ id }) => isLandmarkReplacedBuilding(id)).map(({ id }) => id);
if (process.argv.includes("--landmarks")) {
  process.stdout.write(`${JSON.stringify(landmarkIds)}\n`);
  return;
}
if (process.argv.includes("--mouth-protected")) {
  process.stdout.write(`${JSON.stringify(c.HANOI_BASE_MAP.buildings.filter((h) => isLandmarkReplacedBuilding(h.id) || isOpenShop(h)).map((h) => h.id))}\n`);
  return;
}

const circles = [
  ...c.HANOI_GATES.map(({ x, y }) => [x, y, 10]),
  ...Object.values(c.serviceLots).map(([x, y]) => [x, y, 4]),
  ...c.HANOI_AMBIENT_NPCS.map(({ x, y }) => [x, y, 4]),
  ...c.CONVENIENCE_STORES.map(({ x, y, width, depth }) => [x, y, Math.hypot(width, depth) / 2]),
  ...c.SERVICE_BUILDINGS.map((building) => {
    const points = c.serviceBuildingFrame(building).outline.slice(0, 4);
    const x = points.reduce((sum, p) => sum + p.x, 0) / 4;
    const y = points.reduce((sum, p) => sum + p.y, 0) / 4;
    return [x, y, Math.hypot(building.w, building.d) / 2];
  }),
  ...[...c.HANOI_BASE_MAP.lots, ...c.HANOI_BASE_MAP.landmarks].map(({ x, y, w, d }) => [x, y, Math.hypot(w, d) / 2]),
  ...[c.THAP_BUT.gate, c.THAP_BUT.tower, c.QUAN_AN_VAT_FRAME].map(({ x, y }) => [x, y, 4]),
  ...[c.SALON_LOT_ID, c.BIKE_SHOP_LOT_ID].map((id) => {
    const { outline } = c.HANOI_BASE_MAP.buildings.find((building) => building.id === id);
    const points = outline.slice(0, -1);
    const x = points.reduce((sum, p) => sum + p.x, 0) / points.length;
    const y = points.reduce((sum, p) => sum + p.y, 0) / points.length;
    return [x, y, Math.max(...points.map((p) => Math.hypot(p.x - x, p.y - y)))];
  }),
];
// Chừa đoạn tiếp cận từ phố vào lô dịch vụ trước khi sinh nhà lấp.
const walk = c.createHanoiWalk(
  [...c.HANOI_BASE_MAP.buildings.filter((house) => !house.fill), ...COURT_OBSTACLES, ...TREE_OBSTACLES],
  c.HANOI_BASE_MAP.water,
);
const approaches = [];
const streetSegments = c.HANOI_BASE_MAP.roads
  .filter((road) => road.name && !c.isPedestrianPath(road.kind))
  .flatMap(({ line }) => line.slice(1).map((b, i) => [line[i], b]));
for (const destination of c.HANOI_SERVICES) {
  const anchors = streetSegments.map(([a, b]) => {
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((destination.x - a.x) * dx + (destination.y - a.y) * dy) / (dx * dx + dy * dy) || 0));
    const point = { x: a.x + t * dx, y: a.y + t * dy };
    return { point, distance: Math.hypot(point.x - destination.x, point.y - destination.y) };
  }).sort((a, b) => a.distance - b.distance);
  const anchor = anchors.find(({ point, distance }) => distance <= 50 && walk.clear(point, destination));
  if (!anchor) continue;
  const { point, distance } = anchor;
  for (let step = 0; step < distance; step += 1.5) {
    const t = step / distance;
    approaches.push([point.x + t * (destination.x - point.x), point.y + t * (destination.y - point.y), 1.6]);
  }
}
const json = `${JSON.stringify({ circles, approaches })}\n`;
if (process.argv[2] === "--output") writeFileSync(process.argv[3], json);
else process.stdout.write(json);
