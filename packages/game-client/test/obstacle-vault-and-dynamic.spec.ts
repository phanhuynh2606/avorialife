import {
  HANOI_MAP,
  HANOI_OFFSET,
  HANOI_WALK,
  PLAYER_HEIGHT,
  sweepHanoiVehicle,
  toHanoiWorld,
  vehicleSpeed,
} from "@avoria/game-config";
import { afterEach, describe, expect, it } from "vitest";
import {
  bodyHitsDynamic,
  clearDynamicColliders,
  dynamicAt,
  setDynamicGroup,
  vehicleHitsDynamic,
} from "../src/dynamic-colliders";
import { FARM, houseFootprint } from "../src/farm";
import { GARDEN_BENCH_SEATS } from "../src/surroundings";
import { BANYAN, buildSurroundingsGeometry, CITY_GATE } from "../src/farm/surroundings-geometry";
import { SHOP_POLES } from "../src/shops";
import { farmPropFeet } from "../src/farm-props";
import { setBenchSeats } from "../src/hanoi/hanoi-benches";
import { setPropBoxes, vehicleHitsProp } from "../src/hanoi/prop-colliders";
import { moveCityVehicle, VEHICLE_BLOCK } from "../src/hanoi/vehicle-motion";
import {
  BARNS,
  COOP,
  cityWalkable,
  findCityObstacleVault,
  findFarmVault,
  solidFences,
  walkable,
} from "../src/player-walk";

// Điểm ngoài phố rộng thoáng để thử đặt riêng lẻ từng vật cản client
const OPEN_MAP = { x: 144, y: 435 };
const OPEN = toHanoiWorld(OPEN_MAP);

afterEach(() => {
  setPropBoxes([]);
  setBenchSeats([]);
  clearDynamicColliders();
});

describe("dynamic-colliders", () => {
  it.each(["bicycle", "motorbike", "car"] as const)(
    "sweeps a %s past a bench even when both endpoints are clear",
    (code) => {
      const center = toHanoiWorld({ x: 130, y: 420 });
      const start = { ...center, y: center.y - 4, yaw: 0 };
      const end = { ...center, y: center.y + 4, yaw: 0 };
      expect(
        moveCityVehicle(start, end, code, false).blockedBy,
      ).toBeUndefined();
      setBenchSeats([{ x: center.x, z: center.y, yaw: 0 }]);
      const hit = moveCityVehicle(start, end, code, false);
      expect(hit.blockedBy).toBe(VEHICLE_BLOCK.OBSTACLE);
      expect(hit.pose.y).toBeGreaterThan(start.y);
      expect(hit.pose.y).toBeLessThan(center.y);
      expect(vehicleHitsProp(hit.pose, code)).toBe(false);
      expect(sweepHanoiVehicle(start, hit.pose, code).hit).toBeNull();
      // Dắt từng bước khi hết nhiên liệu phải dừng cùng mép ghế như khi lái.
      const step = vehicleSpeed(code, 0) / 60;
      let pose = start;
      for (let i = 0; i < Math.ceil(8 / step); i++) {
        const next = moveCityVehicle(
          pose,
          { ...pose, y: pose.y + step },
          code,
          false,
        );
        pose = next.pose;
        if (next.blockedBy) break;
      }
      expect(pose.y).toBeCloseTo(hit.pose.y, 2);
      expect(vehicleHitsProp({ ...hit.pose, y: hit.pose.y + 0.01 }, code)).toBe(
        true,
      );
      expect(
        moveCityVehicle(hit.pose, start, code, false).blockedBy,
      ).toBeUndefined();
    },
  );

  it("blocks walkers and vehicles for dynamic circles and rotated boxes", () => {
    setDynamicGroup("city-npcs", [{ kind: "circle", x: OPEN.x, z: OPEN.y, r: 0.32, height: 1.65 }]);
    expect(bodyHitsDynamic(OPEN.x + 0.5, OPEN.y, 0.3)).toBe(true);
    expect(bodyHitsDynamic(OPEN.x + 0.7, OPEN.y, 0.3)).toBe(false);
    expect(vehicleHitsDynamic({ x: OPEN.x, y: OPEN.y - 1.0, yaw: 0 }, "bicycle")).toBe(true);
    expect(vehicleHitsDynamic({ x: OPEN.x, y: OPEN.y - 3.0, yaw: 0 }, "bicycle")).toBe(false);

    // Xe NPC xoay 90° quanh Y: dài 4,2 m theo trục X thế giới, rộng 1,8 m theo trục Z thế giới
    setDynamicGroup("ambient", [{ kind: "box", x: OPEN.x + 10, z: OPEN.y, halfL: 0.9, halfD: 2.1, yaw: Math.PI / 2, height: 1.65 }]);
    expect(bodyHitsDynamic(OPEN.x + 12.2, OPEN.y, 0.3)).toBe(true);
    expect(bodyHitsDynamic(OPEN.x + 10, OPEN.y + 1.3, 0.3)).toBe(false);
    expect(dynamicAt(OPEN.x + 12.2, OPEN.y, 0.3)[0]?.height).toBeGreaterThanOrEqual(PLAYER_HEIGHT);

    setDynamicGroup("city-npcs", []);
    expect(bodyHitsDynamic(OPEN.x, OPEN.y, 0.3)).toBe(false);
  });

  it("stops city vehicles before dynamic NPCs and cars", () => {
    const start = { x: OPEN.x, y: OPEN.y - 3, yaw: 0 };
    const end = { x: OPEN.x, y: OPEN.y + 1, yaw: 0 };
    // Không có NPC: xe đi bình thường
    expect(moveCityVehicle(start, end, "bicycle", false).blockedBy).toBeUndefined();
    // Có NPC đứng chắn giữa đường: xe dừng ngay trước NPC
    setDynamicGroup("city-npcs", [{ kind: "circle", x: OPEN.x, z: OPEN.y, r: 0.32, height: 1.65 }]);
    const hit = moveCityVehicle(start, end, "bicycle", false);
    expect(hit.blockedBy).toBe(VEHICLE_BLOCK.OBSTACLE);
    expect(hit.speedScale).toBe(0);
    expect(hit.pose.y).toBeLessThan(OPEN.y);
  });
});

describe("findCityObstacleVault", () => {
  it("vaults over a stone bench, low street prop, parked bike and pet with serverVault=false", () => {
    // 1. Ghế đá đặt ngoài phố (sâu 0,64 m, lưng cao 0,95 m)
    setBenchSeats([{ x: OPEN.x, z: OPEN.y, yaw: 0 }]);
    const overBench = findCityObstacleVault({ x: OPEN.x, y: OPEN.y + 0.85 }, { x: 0, y: -1 });
    expect(overBench).not.toBeNull();
    expect(overBench!.serverVault).toBe(false);
    expect(overBench!.landing.y).toBeLessThan(OPEN.y - 0.5);
    expect(cityWalkable(overBench!.landing.x, overBench!.landing.y)).toBe(true);
    setBenchSeats([]);

    // 2. Thùng rác / bàn trà thấp trên vỉa hè
    setPropBoxes([{ x: OPEN.x, z: OPEN.y, halfL: 0.83, halfD: 0.29, yaw: 0, height: 0.54 }]);
    const overTea = findCityObstacleVault({ x: OPEN.x, y: OPEN.y + 0.85 }, { x: 0, y: -1 });
    expect(overTea).not.toBeNull();
    expect(overTea!.serverVault).toBe(false);
    expect(overTea!.landing.y).toBeLessThan(OPEN.y - 0.5);
    setPropBoxes([]);

    // 3. Xe đạp của chính mình đỗ ngang (bề ngang hẹp, yên thấp ~1,05 m)
    const parked = { x: OPEN.x, z: OPEN.y, yaw: 0, code: "bicycle" as const };
    const overBike = findCityObstacleVault({ x: OPEN.x - 0.9, y: OPEN.y }, { x: 1, y: 0 }, parked);
    expect(overBike).not.toBeNull();
    expect(overBike!.serverVault).toBe(false);
    expect(overBike!.landing.x).toBeGreaterThan(OPEN.x + 0.5);

    // 4. Thú cưng thấp (~0,55 m) chặn đi bộ nhưng nhảy/lộn qua được
    setDynamicGroup("pets", [{ kind: "circle", x: OPEN.x, z: OPEN.y, r: 0.22, height: 0.55 }]);
    expect(cityWalkable(OPEN.x, OPEN.y)).toBe(false);
    const overPet = findCityObstacleVault({ x: OPEN.x - 0.75, y: OPEN.y }, { x: 1, y: 0 });
    expect(overPet).not.toBeNull();
    expect(overPet!.serverVault).toBe(false);
    expect(overPet!.landing.x).toBeGreaterThan(OPEN.x + 0.4);
  });

  it("refuses to vault over tall props, NPCs and parked cars", () => {
    // Xe bánh mì có mái cao 2,15 m
    setPropBoxes([{ x: OPEN.x, z: OPEN.y, halfL: 0.75, halfD: 0.42, yaw: 0, height: 2.15 }]);
    expect(findCityObstacleVault({ x: OPEN.x, y: OPEN.y + 0.9 }, { x: 0, y: -1 })).toBeNull();
    setPropBoxes([]);

    // NPC cao 1,65 m
    setDynamicGroup("city-npcs", [{ kind: "circle", x: OPEN.x, z: OPEN.y, r: 0.32, height: 1.65 }]);
    expect(findCityObstacleVault({ x: OPEN.x - 0.8, y: OPEN.y }, { x: 1, y: 0 })).toBeNull();
    clearDynamicColliders();

    // Ô tô của mình đỗ: cao ≥ 1,6 m và thân rộng
    const car = { x: OPEN.x, z: OPEN.y, yaw: 0, code: "car" as const };
    expect(findCityObstacleVault({ x: OPEN.x - 1.5, y: OPEN.y }, { x: 1, y: 0 }, car)).toBeNull();
  });

  it("marks a real HANOI_WALK plot-fence vault as serverVault=true", () => {
    // Tìm 1 cạnh rào lô đất trống trên bản đồ thật có thể nhảy qua
    const plot = HANOI_MAP.plots?.find((p) => p.outline.length >= 4);
    expect(plot).toBeDefined();
    let found = false;
    for (let i = 0; i + 1 < plot!.outline.length && !found; i++) {
      const a = plot!.outline[i]!, b = plot!.outline[i + 1]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 3) continue;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
      for (const s of [1, -1]) {
        const start = toHanoiWorld({ x: mx + nx * s * 1.1, y: my + ny * s * 1.1 });
        const plan = findCityObstacleVault(start, { x: -nx * s, y: -ny * s });
        if (plan) {
          expect(plan.serverVault).toBe(true);
          expect(HANOI_WALK.walkable({ x: plan.landing.x - HANOI_OFFSET.x, y: plan.landing.y - HANOI_OFFSET.y })).toBe(true);
          found = true;
          break;
        }
      }
    }
    expect(found).toBe(true);
  });
});

describe("farm obstacles and vaulting", () => {
  const houseLevel = 1;
  const rects = [...houseFootprint(houseLevel), ...farmPropFeet(houseLevel), COOP, ...BARNS];
  const fences = solidFences(houseLevel);

  it("keeps every background tree and shop post out of the playable lane", () => {
    const { geos, plants } = buildSurroundingsGeometry();
    for (const [, geometry] of geos) geometry.dispose();
    const canStand = (x: number, z: number) =>
      walkable(x, z, rects, fences, false, houseLevel, 6);
    expect(plants.length).toBeGreaterThan(0);
    for (const { x, z } of [BANYAN, ...plants])
      expect(canStand(x, z), `tree at ${x}, ${z}`).toBe(false);
    for (const [x, z] of SHOP_POLES) expect(canStand(x, z)).toBe(false);
    expect(canStand(CITY_GATE.x, CITY_GATE.z)).toBe(true);
  });

  it("blocks yard furniture, hay bales, jars, flower beds, bamboo and clothes line while keeping spawn and lanes open", () => {
    // Spawn và lối đi chính vẫn thoáng
    expect(walkable(FARM.spawn[0], FARM.spawn[2], rects, fences, false, houseLevel, 6)).toBe(true);
    expect(walkable(0, 0, rects, fences, false, houseLevel, 6)).toBe(true);

    // Bàn trà dưới gốc khế, 3 kiện rơm khu gà, dây phơi quần áo, luống hoa, bụi tre phải chặn
    const seatX = FARM.tree[0] + 1.9, seatZ = FARM.tree[2] + 2.6;
    expect(walkable(seatX, seatZ, rects, fences, false, houseLevel, 6)).toBe(false);
    expect(walkable(6.6, 12.05, rects, fences, false, houseLevel, 6)).toBe(false);
    expect(walkable(-20, -16, rects, fences, false, houseLevel, 6)).toBe(false);
    expect(walkable(-16, -2.1, rects, fences, false, houseLevel, 6)).toBe(false);
  });

  it("lets players vault over low yard obstacles and grown crops, but not tall trees, clothes line or out-of-lane walls", () => {
    // Ghế đá ngoài cổng vườn nằm sát mép rào bên kia ngõ (z = LANE.z1 - 0,7) nên không được lộn ra ngoài ranh ngõ
    const bench = GARDEN_BENCH_SEATS[0]!;
    expect(findFarmVault({ x: bench.x, y: bench.z - 0.8 }, { x: 0, y: 1 }, rects, fences, houseLevel, 6)).toBeNull();

    // Bảng Nhật ký trong sân nhà (cao 1,25 m, 2 bên đều thoáng)
    const [bx, , bz] = FARM.logBoard;
    const overBoard = findFarmVault({ x: bx, y: bz + 0.7 }, { x: 0, y: -1 }, rects, fences, houseLevel, 6);
    expect(overBoard).not.toBeNull();
    expect(overBoard!.landing.y).toBeLessThan(bz - 0.4);

    // Kiện rơm khu gà (cao 1,0 m)
    const overHay = findFarmVault({ x: 6.6, y: 11.1 }, { x: 0, y: 1 }, rects, fences, houseLevel, 6);
    expect(overHay).not.toBeNull();
    expect(overHay!.landing.y).toBeGreaterThan(12.5);

    // Thân cây trồng đã lớn chặn giữa ô, nhưng vẫn đi lách giữa 2 luống và nhảy qua được
    const [p0x, p0z] = FARM.plots[0]!;
    const [p1x, p1z] = FARM.plots[1]!;
    setDynamicGroup("crops", [
      { kind: "circle", x: p0x, z: p0z, r: 0.18, height: 0.65 },
      { kind: "circle", x: p1x, z: p1z, r: 0.18, height: 0.65 },
    ]);
    expect(walkable(p0x, p0z, rects, fences, false, houseLevel, 6)).toBe(false);
    expect(walkable((p0x + p1x) / 2, (p0z + p1z) / 2, rects, fences, false, houseLevel, 6)).toBe(true);
    const overCrop = findFarmVault({ x: p0x, y: p0z + 0.7 }, { x: 0, y: -1 }, rects, fences, houseLevel, 6);
    expect(overCrop).not.toBeNull();

    // Thú cưng ở sân nhà (cao 0,55 m) chặn đi bộ và nhảy/lộn qua được
    setDynamicGroup("pets", [{ kind: "circle", x: 0, z: 4, r: 0.22, height: 0.55 }]);
    expect(walkable(0, 4, rects, fences, false, houseLevel, 6)).toBe(false);
    expect(findFarmVault({ x: 0, y: 4.75 }, { x: 0, y: -1 }, rects, fences, houseLevel, 6)).not.toBeNull();

    // Không lộn qua cây khế (cao) hoặc nhà
    expect(findFarmVault({ x: FARM.tree[0] + 1.2, y: FARM.tree[2] }, { x: -1, y: 0 }, rects, fences, houseLevel, 6)).toBeNull();
  });
});
