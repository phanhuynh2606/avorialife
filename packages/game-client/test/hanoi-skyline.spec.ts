import {
  HANOI_MAP,
  perimeterWalls,
  fromHanoiWorld,
  HANOI_VEHICLE_FOOTPRINTS,
  toHanoiWorld,
  HANOI_WALK,
  type VehiclePose,
  hanoiSurfaceAt,
  planStreetLife,
  proceduralBuildings,
} from "@avoria/game-config";
import { moveCityVehicle } from "../src/hanoi/vehicle-motion";
import { DONG_KINH_SQUARE } from "../src/hanoi/city-prop-placements";
import { planHouseStyles, hasFlatRoof } from "../src/hanoi/hanoi-houses";
import { EXTRA_LANDMARKS } from "../src/hanoi/landmarks-extended";
import { expect, it } from "vitest";
import { buildCityDetailPlan } from "../src/hanoi/city-detail-plan";
import { packSkyline, restoreSkyline } from "../src/hanoi/skyline";
import { HANOI_SKYLINE, LOW_ROOFS } from "../src/hanoi/skyline.generated";
import { LANDMARK_TRIM } from "../src/hanoi/landmark-lighting";
import { retailFront } from "../src/hanoi/facade-retail";

it("keeps the far buildings outside the perimeter wall and their geometry finite", () => {
  const centers = perimeterWalls(HANOI_MAP.bounds).map((w) => w.center);
  const [west, east] = [Math.min(...centers.map((c) => c.x)), Math.max(...centers.map((c) => c.x))];
  const [north, south] = [Math.min(...centers.map((c) => c.y)), Math.max(...centers.map((c) => c.y))];
  const outside = (x: number, z: number) => x < west || x > east || z < north || z > south;
  for (const ring of LOW_ROOFS) {
    expect(ring.length).toBeGreaterThanOrEqual(3);
    for (const [x, z] of ring) expect(outside(x, z), `${x},${z}`).toBe(true);
  }
  // Góc thật của khối tháp sau khi xoay, khớp kit.at(yaw) trong skyline.ts.
  for (const [x, z, w, d, , yaw] of HANOI_SKYLINE) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    for (const [u, v] of [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]] as const)
      expect(outside(x + c * u + s * v, z - s * u + c * v), `${x},${z}`).toBe(true);
  }
  const { treeGroups } = buildCityDetailPlan();
  const { shell, lights, trees } = restoreSkyline(structuredClone(packSkyline(treeGroups)));
  const windows = lights.attributes.position!;
  for (let i = 0; i < windows.count; i++) {
    const x = windows.getX(i),
      z = windows.getZ(i);
    if (Math.abs(x) < 190 && Math.abs(z) < 390)
      throw new Error("Ô sáng lệch khỏi khối nhà");
  }
  trees.computeBoundingBox();
  expect(trees.boundingBox!.min.y).toBeGreaterThan(0);
  shell.computeBoundingBox();
  expect(shell.boundingBox!.max.y).toBe(107);
  for (const mesh of [
    shell,
    lights,
    trees,
    ...Object.values(LANDMARK_TRIM).map((build) => build!()),
  ]) {
    expect(mesh.attributes.position!.count).toBeGreaterThan(0);
    expect(mesh.attributes.position!.array.every(Number.isFinite)).toBe(true);
    mesh.dispose();
  }
});

it("decorates the Hàng Khay shopfront only on its street side", () => {
  const a = { x: 150, y: 291 },
    b = { x: 161, y: 294 };
  expect(retailFront(a, b, 1)).toBe(true);
  expect(retailFront(a, b, -1)).toBe(false);
});

it("fits only the ice cream fascia to the two new Hàng Bài lots", () => {
  const shops = EXTRA_LANDMARKS.filter((l) => l.sign?.fascia);
  expect(shops.map((l) => l.name)).toEqual(["Kem Tràng Tiền"]);
  expect(shops[0]!.scaleX! * 12).toBeCloseTo(10.08);
});

it("giữ chiều cao của từng lô khi phối tầng và mở lối quanh đài phun", () => {
  const lots = proceduralBuildings(HANOI_MAP.buildings).filter(
    (h) => h.mappedFacade,
  );
  const styles = planHouseStyles(lots);
  expect(lots).toHaveLength(27);
  for (const lot of lots) {
    expect(styles.get(lot.id)?.height).toBe(lot.height);
    expect(hasFlatRoof(lot)).toBe(true);
  }
  expect(styles.get(547)?.height).toBe(26);
  expect(styles.get(549)?.height).toBe(30);
  expect(HANOI_WALK.walkable(DONG_KINH_SQUARE)).toBe(false);
  const { poles, lamps } = planStreetLife(0.22);
  for (const post of [...poles, ...lamps]) {
    expect(
      Math.hypot(post.x - DONG_KINH_SQUARE.x, post.z - DONG_KINH_SQUARE.y),
    ).toBeGreaterThan(14);
  }
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8;
    expect(
      hanoiSurfaceAt({
        x: DONG_KINH_SQUARE.x + 11 * Math.cos(a),
        y: DONG_KINH_SQUARE.y + 11 * Math.sin(a),
      }),
    ).toBe("road");
    expect(
      HANOI_WALK.walkable({
        x: DONG_KINH_SQUARE.x + 5 * Math.cos(a),
        y: DONG_KINH_SQUARE.y + 5 * Math.sin(a),
      }),
    ).toBe(true);
  }
});

it("cho xe ôm trọn vòng xuyến và rẽ từ Đinh Tiên Hoàng sang Lê Thái Tổ", () => {
  const { x, y } = DONG_KINH_SQUARE;
  for (const code of ["sedan_ev", "fullsize_suv", "motorbike"] as const) {
    const [half, rear, front] = HANOI_VEHICLE_FOOTPRINTS[code];
    const checkStep = (prev: VehiclePose, next: VehiclePose) => {
      expect(moveCityVehicle(prev, next, code, true).blockedBy).toBeUndefined();
      const center = fromHanoiWorld(next);
      const sin = Math.sin(next.yaw),
        cos = Math.cos(next.yaw);
      for (const side of [-half, half]) {
        for (const along of [-rear, front]) {
          expect(
            hanoiSurfaceAt({
              x: center.x + side * cos + along * sin,
              y: center.y - side * sin + along * cos,
            }),
          ).toBe("road");
        }
      }
    };
    for (const radius of [11.4, 14.4]) {
      const at = (angle: number) => ({
        ...toHanoiWorld({
          x: x + radius * Math.cos(angle),
          y: y + radius * Math.sin(angle),
        }),
        yaw: Math.PI - angle,
      });
      let prev = at(0);
      for (let i = 1; i <= 180; i++) {
        const a = (-i * Math.PI) / 90;
        const next = at(a);
        checkStep(prev, next);
        prev = next;
      }
    }
    // Ôm sát mũi vỉa hè cũ tại điểm đón, theo cả hai hướng.
    for (const direction of [-1, 1]) {
      const corner = (step: number) => {
        const a = ((direction === 1 ? step : 60 - step) * Math.PI) / 120;
        return {
          ...toHanoiWorld({ x: 72.5 - 8.7 * Math.sin(a), y: -413.5 + 8.7 * Math.cos(a) }),
          yaw: -direction * Math.PI / 2 - a,
        };
      };
      for (let i = 1; i <= 60; i++) checkStep(corner(i - 1), corner(i));
    }
    // Cua liên tục qua các điểm điều khiển trên hai phố.
    const turn = (t: number) => {
      const u = 1 - t;
      return {
        x: 70 * u ** 3 + 3 * 43 * u * u * t + 3 * 35 * u * t * t + 35 * t ** 3,
        y:
          -403 * u ** 3 -
          3 * 403 * u * u * t -
          3 * 387 * u * t * t -
          431 * t ** 3,
      };
    };
    let prev = { ...toHanoiWorld(turn(0)), yaw: -Math.PI / 2 };
    for (let i = 1; i <= 160; i++) {
      const p = turn(i / 160),
        q = turn((i - 1) / 160);
      const next = {
        ...toHanoiWorld(p),
        yaw: Math.atan2(p.x - q.x, p.y - q.y),
      };
      checkStep(prev, next);
      prev = next;
    }
  }
});
