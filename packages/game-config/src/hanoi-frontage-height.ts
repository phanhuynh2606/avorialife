import type { SERVICE_BUILDINGS } from "./hanoi-layout";
import type { Point } from "./hanoi-walk";
import { LICENSE_CENTER_CODE } from "./world";

/** Local coordinates match serviceBuildingFrame. Positive depth goes inside. */
export function frontageFloor(
  building: (typeof SERVICE_BUILDINGS)[number],
  front: Point,
  yaw: number,
  base: number,
) {
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw);
  const reach = Math.hypot(building.w / 2, building.d) + 2;
  return (x: number, y: number) => {
    const dx = x - front.x,
      dy = y - front.y;
    if (Math.abs(dx) > reach || Math.abs(dy) > reach) return 0;
    const u = dx * cos - dy * sin;
    // Rotating a point on the front edge back to local space can yield -1e-14.
    const depth = -dx * sin - dy * cos + 1e-7;
    if (building.code === "showroom_oto") {
      // Scaled slab from showroom-oto.generated, then the two ShowroomFacade steps.
      if (Math.abs(u) > 13.64 || depth < -3.9 || depth > 10.4) return 0;
      if (Math.abs(u) <= 1.92 && depth >= -2.33 && depth <= 0.13)
        return base + (depth < -1.67 ? 0.165 : 0.325);
      return base;
    }
    if (building.code === "tiem_xe_dap") {
      // The workshop tiles stop behind the counter, not at the rear of the lot.
      return depth >= -0.02 && depth <= 2.37 && Math.abs(u) <= building.w / 2
        ? base + (building.slab ?? 0)
        : 0;
    }
    if (
      !("slab" in building) ||
      !building.slab ||
      depth < 0 ||
      depth > building.d
    )
      return 0;
    const half = building.w / 2;
    const left = building.rear?.[0] ?? -half,
      right = building.rear?.[1] ?? half;
    if (
      u < -half + ((left + half) * depth) / building.d ||
      u > half + ((right - half) * depth) / building.d
    )
      return 0;
    if (building.code === "cho_troi" && Math.abs(u) <= 1.36 && depth >= 0.03)
      return base + 0.116;
    if (
      building.code === LICENSE_CENTER_CODE &&
      Math.abs(u - (building.doorAlong ?? 0)) <= 2.235 &&
      depth >= 0.018
    )
      return base + 0.034;
    return base + building.slab;
  };
}
