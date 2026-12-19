import { HANOI_VEHICLE_FOOTPRINTS, toHanoiWorld, type VehicleCode, type VehiclePose } from "@avoria/game-config";
import { planDistrictTrees } from "./street-trees-plan";

// Cây ven phố chỉ dựng ở client (street-trees-plan) nên không có trong HANOI_WALK: chặn thân cây tại đây
const TRUNK_R = 0.3;
const CELL = 8;
let grid: Map<string, { x: number; y: number }[]> | undefined;

function trunksNear(x: number, y: number, reach: number) {
  if (!grid) {
    grid = new Map();
    for (const t of planDistrictTrees()) {
      const p = toHanoiWorld({ x: t.x, y: t.z });
      const key = `${Math.floor(p.x / CELL)}:${Math.floor(p.y / CELL)}`;
      grid.get(key)?.push(p) ?? grid.set(key, [p]);
    }
  }
  const out: { x: number; y: number }[] = [];
  for (let i = Math.floor((x - reach) / CELL); i <= Math.floor((x + reach) / CELL); i++)
    for (let j = Math.floor((y - reach) / CELL); j <= Math.floor((y + reach) / CELL); j++)
      out.push(...(grid.get(`${i}:${j}`) ?? []));
  return out;
}

/** Thân người bán kính r chạm gốc cây ven phố (toạ độ thế giới). */
export const bodyHitsStreetTree = (x: number, y: number, r: number) =>
  trunksNear(x, y, r + TRUNK_R).some((t) => Math.hypot(t.x - x, t.y - y) < r + TRUNK_R);

/** Khung xe (theo HANOI_VEHICLE_FOOTPRINTS) chồng lên gốc cây ven phố. */
export function vehicleHitsStreetTree(pose: VehiclePose, code: VehicleCode, from?: VehiclePose) {
  const [half, rear, front] = HANOI_VEHICLE_FOOTPRINTS[code]!;
  function touches(p: VehiclePose, t: { x: number; y: number }) {
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    const dx = t.x - p.x, dy = t.y - p.y;
    const along = dx * sin + dy * cos, side = dx * cos - dy * sin;
    return Math.abs(side) < half + TRUNK_R && along > -rear - TRUNK_R && along < front + TRUNK_R;
  }
  return trunksNear(pose.x, pose.y, Math.max(rear, front) + half + TRUNK_R)
    .some((t) => touches(pose, t) && (!from || !touches(from, t)));
}
