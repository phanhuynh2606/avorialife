import { expect, it } from "vitest";
import { courtPoint, FUEL_STATIONS, HANOI_VEHICLE_FOOTPRINTS, HANOI_MAP, HANOI_SURFACE, hanoiSurfaceAt, hanoiWorldHeight, stationRamp, stationSolidParts, STATION_DRIVEWAY_WIDTH, sweepHanoiVehicle, toHanoiWorld } from "@avoria/game-config";
import { setPropBoxes, setVehicleBoxes, vehicleHitsProp, type PropBox } from "../src/hanoi/prop-colliders";
import { moveCityVehicle } from "../src/hanoi/vehicle-motion";
import { setDynamicGroup, vehicleHitsDynamic } from "../src/dynamic-colliders";

const OPEN = { ...toHanoiWorld({ x: 130, y: 420 }), yaw: 0 };
const NPC = { kind: "box", x: OPEN.x, z: OPEN.y + 5, halfL: 1.12, halfD: 2.8, yaw: 0, height: 1.65 } as const;
const SUPER = "supercar";

it("không đẩy xe vào vật phía sau và chỉ cho lùi ra khi đường trống", () => {
  const rear = HANOI_VEHICLE_FOOTPRINTS[SUPER]![1];
  const barrier = { kind: "circle", x: OPEN.x, z: OPEN.y - rear - 0.32, r: 0.3, height: 1.6 } as const;
  try {
    setDynamicGroup("ambient", [NPC, barrier]);
    const reverse = { ...OPEN, y: OPEN.y - 0.5 };
    expect(moveCityVehicle(OPEN, reverse, SUPER, false)).toMatchObject({ pose: OPEN, speedScale: 0 });
    setDynamicGroup("ambient", [NPC]);
    const exit = moveCityVehicle(OPEN, reverse, SUPER, false);
    expect(exit.speedScale).toBe(1);
    expect(vehicleHitsDynamic(exit.pose, SUPER)).toBe(false);
  } finally {
    setDynamicGroup("ambient", []);
  }
});

it("đang kẹt ghế vẫn bị xe NPC phía trước chặn", () => {
  const ahead = { ...NPC, z: NPC.z + 0.5 };
  setVehicleBoxes([{ x: OPEN.x, z: OPEN.y, halfL: 0.4, halfD: 0.4, yaw: 0 }]);
  setDynamicGroup("ambient", [ahead]);
  try {
    const hit = moveCityVehicle(OPEN, { ...OPEN, y: OPEN.y + 1 }, SUPER, false);
    expect(hit.speedScale).toBe(0);
    expect(vehicleHitsDynamic(hit.pose, SUPER)).toBe(false);
  } finally {
    setVehicleBoxes([]);
    setDynamicGroup("ambient", []);
  }
});

it("va vào sườn nghiêng 45 độ chỉ giữ phần vận tốc trượt chiếu lên hướng lái", () => {
  const [half, , front] = HANOI_VEHICLE_FOOTPRINTS[SUPER]!;
  const offset = (NPC.halfL + (half + front) / Math.SQRT2 + 0.2) / Math.SQRT2;
  setDynamicGroup("ambient", [{ ...NPC, x: OPEN.x - offset, z: OPEN.y + offset, yaw: Math.PI / 4 }]);
  try {
    const hit = moveCityVehicle(OPEN, { ...OPEN, y: OPEN.y + 1 }, SUPER, false);
    expect(hit.speedScale).toBeCloseTo(0.5);
    expect(vehicleHitsDynamic(hit.pose, SUPER)).toBe(false);
  } finally {
    setDynamicGroup("ambient", []);
  }
});

it("stops at a street prop or a bench on the driveway and still lets a vehicle already inside drive out", () => {
  const lot = (HANOI_MAP.lots ?? []).find(({ id }) => id in FUEL_STATIONS)!;
  const yaw = lot.angle * Math.PI / 180;
  const at = (z: number) => ({ ...toHanoiWorld(courtPoint(lot, 0, z)), yaw });
  const start = lot.d / 2 + 3.5, end = lot.d / 2 - 1;
  // mỗi frame xe nhích 0,5 m từ start tới end; trả về đoạn bị chặn (nếu có)
  const drive = () => {
    for (let z = start; z > end + 1e-9; z -= 0.5) {
      const motion = moveCityVehicle(at(z), at(Math.max(end, z - 0.5)), "car", true);
      if (motion.blockedBy === "obstacle") return z;
    }
    return null;
  };
  const propAt = lot.d / 2 + 0.2; // xa điểm xuất phát hơn tầm chiếm của xe lúc cất bước
  const inside = at(propAt);
  const prop: PropBox = { x: inside.x, z: inside.y, halfL: 0.4, halfD: 0.4, yaw };
  try {
    // không có đồ: cả lối vào thông thoáng
    expect(moveCityVehicle(at(start), at(end), "car", true)).toEqual({ pose: at(end), speedScale: 1, blockedBy: undefined });
    for (const register of [setPropBoxes, setVehicleBoxes]) {
      register([prop]);
      const stoppedAt = drive();
      expect(stoppedAt).not.toBeNull();
      // dừng sát mép gần của món: chưa chạm vào món, nhích thêm 8 cm nữa thì chạm
      const stop = moveCityVehicle(at(stoppedAt!), at(stoppedAt! - 0.5), "car", true).pose;
      expect(vehicleHitsProp(stop, "car")).toBe(false);
      const on = { x: stop.x + Math.sin(stop.yaw) * 0.08, y: stop.y + Math.cos(stop.yaw) * 0.08, yaw: stop.yaw };
      expect(vehicleHitsProp({ x: 2 * stop.x - on.x, y: 2 * stop.y - on.y, yaw: stop.yaw }, "car")).toBe(true);
      expect(Math.hypot(stop.x - at(stoppedAt!).x, stop.y - at(stoppedAt!).y)).toBeLessThan(0.5);
      // xe đã nằm trong chân món (vừa lên/xuống ở chỗ hẹp) vẫn đi ra được, không kẹt vĩnh viễn
      expect(vehicleHitsProp(inside, "car")).toBe(true);
      for (let z = propAt; z > end + 1e-9; z -= 0.5)
        expect(moveCityVehicle(at(z), at(Math.max(end, z - 0.5)), "car", true).speedScale).toBeGreaterThan(0);
    }
  } finally {
    setPropBoxes([]);
    setVehicleBoxes([]);
  }
});

it("identifies a curb on an otherwise clear motorcycle path", () => {
  const from = { x: 425, y: 853, yaw: Math.PI / 2 };
  const to = { ...from, x: from.x + 0.5 };
  expect(moveCityVehicle(from, to, "motorbike", false).speedScale).toBe(1);
  expect(moveCityVehicle(from, to, "motorbike", true)).toMatchObject({
    pose: from,
    speedScale: 0,
    blockedBy: "curb",
  });
});

it.each((HANOI_MAP.lots ?? []).filter(({ id }) => id in FUEL_STATIONS))(
  "keeps the driveway open and the visible station fixtures solid at $id",
  (lot) => {
    const yaw = lot.angle * Math.PI / 180;
    const at = (x: number, z: number) => ({ ...toHanoiWorld(courtPoint(lot, x, z)), yaw });
    const from = at(0, lot.d / 2 + 3.5);
    const to = at(0, lot.d / 2 - 1);
    expect(moveCityVehicle(from, to, "car", true)).toEqual({ pose: to, speedScale: 1, blockedBy: undefined });
    const ramp = stationRamp(lot, hanoiSurfaceAt);
    for (const side of [-0.5, 0, 0.5]) {
      const offset = side * STATION_DRIVEWAY_WIDTH;
      const edge = { x: ramp.to.x + Math.cos(yaw) * offset, y: ramp.to.y - Math.sin(yaw) * offset };
      expect(hanoiSurfaceAt(edge)).not.toBe("road");
      expect(hanoiSurfaceAt({ x: edge.x + Math.sin(yaw) * 0.02, y: edge.y + Math.cos(yaw) * 0.02 })).toBe("road");
    }
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const { x, y } = toHanoiWorld({ x: ramp.from.x + (ramp.to.x - ramp.from.x) * t, y: ramp.from.y + (ramp.to.y - ramp.from.y) * t });
      expect(hanoiWorldHeight(x, y)).toBeCloseTo(HANOI_SURFACE.court + (HANOI_SURFACE.road - HANOI_SURFACE.court) * t);
    }
    const [post] = stationSolidParts(lot);
    expect(post).toBeDefined();
    const fixture = at(post!.x, post!.z);
    expect(sweepHanoiVehicle(fixture, fixture, "car").hit).not.toBeNull();
  },
);

it("stops at a post on direct impact and retains tangential motion on a scrape", () => {
  const from = { ...toHanoiWorld({ x: -57.9811, y: -101.8745 }), yaw: Math.PI };
  const to = { ...from, y: from.y - 1.5 };
  const direct = moveCityVehicle(from, to, "car", false);
  expect(direct.pose.y).toBeCloseTo(423.19, 2);
  expect(direct.blockedBy).toBe("obstacle");
  expect(direct.speedScale).toBeLessThan(0.01);

  const scrape = moveCityVehicle(from, { ...to, x: to.x + 0.45 }, "car", false);
  expect(scrape.pose.x).toBeGreaterThan(from.x + 0.3);
  expect(scrape.speedScale).toBeGreaterThan(0.1);
  expect(scrape.speedScale).toBeLessThan(0.95);
  expect(sweepHanoiVehicle(scrape.pose, scrape.pose, "car").hit).toBeNull();
});
