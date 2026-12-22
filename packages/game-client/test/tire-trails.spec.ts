import { expect, it } from "vitest";
import { Group, Vector3 } from "three/webgpu";
import { TIRE_EFFECTS, toHanoiWorld } from "@avoria/game-config";
import { createPool, tireSampler } from "../src/vehicles/TireTrails";

function carAt(x = 508.75, rain = false) {
  const car = new Group();
  const pos = toHanoiWorld({ x, y: 270 });
  car.position.set(pos.x, 0, pos.y);
  for (const side of ["l", "r"]) {
    for (const axle of ["f", "r"]) {
      const wheel = new Group();
      wheel.name = "wheel_" + axle + "_" + side;
      wheel.position.set(
        side === "l" ? 0.75 : -0.75,
        0.3,
        axle === "f" ? -1 : 1,
      );
      car.add(wheel);
    }
  }
  const pool = createPool(rain);
  const sample = tireSampler({ current: car }, pool);
  sample(0.05, 15);
  car.position.z += 0.7;
  return {
    car,
    sample,
    live: () => pool.slots.filter((slot) => slot.age === 0),
  };
}

it("drift leaves two rear marks without smoke", () => {
  const { sample, live } = carAt();
  sample(0.05, 5, 0, 0, true);
  expect(live()).toHaveLength(2);
  expect(live().every((slot) => slot.mark)).toBe(true);
});

it("đường mưa chỉ bắn nước từ hai bánh sau khi chạy nhanh", () => {
  const { sample, car, live } = carAt(undefined, true);
  sample(0.05, 5, 0, 0);
  expect(live()).toHaveLength(0);
  car.position.z += 0.7;
  sample(0.05, 15, 0, 0);
  expect(live()).toHaveLength(2);
  expect(live().every((s) => s.spray && s.center.z < car.position.z)).toBe(
    true,
  );
});

it.each([
  [14, 15, 0],
  [15, 0, -0.9],
  [14, undefined, undefined],
])(
  "phanh hoặc cua ở %s m/s, kể cả giảm tốc remote (%s, %s)",
  (speed, brake, steer) => {
    const { sample, car, live } = carAt();
    sample(0.05, speed!, brake, steer);
    expect(live().filter((s) => s.mark)).toHaveLength(2);
    expect(live().filter((s) => !s.mark)).toHaveLength(2);
    expect(live().every((s) => s.center.z < car.position.z)).toBe(true);
  },
);

it("không nối vệt khi thả ga, đi chậm hay dịch chuyển tức thời", () => {
  const { sample, car, live } = carAt();
  sample(0.05, 14.8);
  car.position.z += 0.6;
  sample(0.05, 4, 14, 1);
  car.position.z += 10;
  sample(0.05, 14, 14, 1);
  expect(live()).toHaveLength(0);
});

it("bánh trên vỉa hè chỉ hất bụi", () => {
  const { sample, live } = carAt(514);
  sample(0.05, 2, 0, 0);
  expect(live()).toHaveLength(2);
  expect(live().every((s) => s.dust && !s.mark)).toBe(true);
});

it("pool đầy ghi đè phần tử cũ nhất", () => {
  const pool = createPool();
  const first = pool.slots[0];
  const p = new Vector3();
  for (let i = 0; i <= TIRE_EFFECTS.capacity; i++) pool.emit(p.setX(i), true);
  expect(pool.slots).toHaveLength(TIRE_EFFECTS.capacity);
  expect(first?.center.x).toBe(TIRE_EFFECTS.capacity);
});
