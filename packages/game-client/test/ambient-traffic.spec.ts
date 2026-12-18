import { expect, it } from "vitest";
import type { HanoiAmbientTrack } from "@avoria/game-config";
import {
  ambientDensity,
  overlap,
  spawnRoadUser,
  stepRoadUser,
  type RoadUser,
} from "../src/hanoi/ambient-traffic";

it("uses Vietnam rush hours, with quieter traffic overnight and no extra peak instances", () => {
  for (const [start, end] of [
    [6, 9],
    [11, 13.5],
    [17, 20],
  ] as const) {
    expect(ambientDensity(start - 1 / 60)).toBe(0.7);
    expect(ambientDensity(start)).toBe(1);
    expect(ambientDensity(end - 1 / 60)).toBe(1);
    expect(ambientDensity(end)).toBe(0.7);
  }
  expect(ambientDensity(21)).toBe(0.35);
  expect(ambientDensity(0)).toBe(0.35);
  expect(ambientDensity(5 - 1 / 60)).toBe(0.35);
  expect(ambientDensity(5)).toBe(0.7);
});

function lane(
  x: number,
  z: number,
  endX: number,
  endZ: number,
  to = 0,
): HanoiAmbientTrack {
  return {
    a: { x, y: z },
    b: { x: endX, y: endZ },
    yaw: Math.atan2(endX - x, endZ - z),
    length: Math.hypot(endX - x, endZ - z),
    links: [{ to }],
  };
}
const away = { x: 300, z: 300, yaw: 0, halfWidth: 0.36, halfLength: 0.36 };
const clear = () => false;
function run(
  traffic: RoadUser[],
  tracks: HanoiAmbientTrack[],
  seconds: number,
  player = away,
  blocked: (x: number, z: number) => boolean = clear,
) {
  for (let frame = 0; frame < seconds * 30; frame++) {
    for (const a of traffic)
      stepRoadUser(a, tracks, traffic, player, 1 / 30, blocked);
    for (const [i, a] of traffic.entries()) {
      for (const b of traffic.slice(i + 1))
        if (overlap(a, b)) throw new Error("overlap at " + frame);
    }
  }
}

it("keeps a faster bike behind a car starting six metres ahead, even while queuing for the player", () => {
  const road = lane(0, 0, 0, 200);
  const car = spawnRoadUser("car", road, 0.1),
    bike = spawnRoadUser("motorbike", road, 0.07);
  const traffic = [car, bike];
  run(traffic, [road], 6);
  expect(car.z).toBeCloseTo(74);
  expect(car.z - bike.z).toBeGreaterThan(3.85);
  run(traffic, [road], 8, { ...away, x: 0, z: 90 });
  expect(car.z).toBeLessThan(87);
  expect(bike.speed).toBeLessThan(0.01);
  const stopped = bike.traveled;
  run(traffic, [road], 1, { ...away, x: 0, z: 90 });
  expect(bike.traveled).toBeCloseTo(stopped, 2);
  run(traffic, [road], 4);
  expect(bike.z).toBeGreaterThan(90);
});

it("lets both cars clear a simultaneous perpendicular arrival", () => {
  const roads = [lane(-60, 0, 60, 0), lane(0, -60, 0, 60, 1)];
  const cars = roads.map((road) => spawnRoadUser("car", road, 0.35));
  run(cars, roads, 7);
  expect(cars[0]!.x).toBeGreaterThan(5);
  expect(cars[1]!.z).toBeGreaterThan(5);
});

it("slows down and steers into a bend, then straightens", () => {
  const roads = [lane(0, -20, 0, 0, 1), lane(0, 0, 80, 0, 1)];
  const car = spawnRoadUser("car", roads[0]!, 0.85);
  run([car], roads, 0.6);
  expect(car.speed).toBeLessThan(9);
  expect(car.steering).toBeGreaterThan(0.1);
  run([car], roads, 2);
  expect(car.yaw).toBeCloseTo(Math.PI / 2, 3);
  expect(car.steering).toBeCloseTo(0, 2);
});

it("yields to a walker on a zebra crossing then resumes", () => {
  const road = lane(0, -50, 0, 100);
  const car = spawnRoadUser("car", road, 0.2);
  const start = lane(-14, 0, -4, 0, 2);
  start.links[0]!.turn = { ...lane(-4, 0, 4, 0), crossing: true };
  const walker = spawnRoadUser("walker", start, 0.99);
  const roads = [road, start, lane(4, 0, 30, 0, 2)];
  run([car, walker], roads, 3);
  expect(car.z).toBeLessThan(-3);
  expect(walker.x).toBeCloseTo(-0.05);
  run([car, walker], roads, 6);
  expect(car.z).toBeGreaterThan(5);
  expect(walker.x).toBeGreaterThan(4);
});

it("turns back before a street prop without teleporting", () => {
  const road = lane(0, 0, 10, 0, 1),
    back = lane(10, 0, 0, 0);
  road.reverse = 1;
  back.reverse = 0;
  const walker = spawnRoadUser("walker", road, 0.4);
  run([walker], [road, back], 3, away, (x: number) => x >= 5);
  expect(walker.x).toBeLessThan(3);
  expect(walker.track).toBe(back);
});

it("waits upstream of a shared lane until the other car has merged", () => {
  const left = lane(-12, -40, -2, -4, 2),
    right = lane(12, -40, 2, -4, 2);
  left.links[0]!.turn = lane(-2, -4, 0, 0);
  right.links[0]!.turn = lane(2, -4, 0, 0);
  const cars = [
    spawnRoadUser("car", left, 0.5),
    spawnRoadUser("car", right, 0.5),
  ];
  run(cars, [left, right, lane(0, 0, 0, 100, 2)], 9);
  expect(Math.min(...cars.map((a) => a.z))).toBeGreaterThan(10);
});

it("takes the sidewalk instead of entering a crossing with a blocked exit", () => {
  const start = lane(-14, 0, -4, 0, 1);
  start.links[0]!.turn = { ...lane(-4, 0, 4, 0), crossing: true };
  const walker = spawnRoadUser("walker", start, 0.99);
  start.links.push({ to: 2 });
  const paths = [start, lane(4, 0, 4, 30, 1), lane(-4, 0, -4, 30, 2)];
  run([walker], paths, 3, away, (x) => x > 3.6);
  expect(walker.x).toBe(-4);
  expect(walker.z).toBeGreaterThan(3);
});

it("brakes progressively behind a stopped car and resumes when it leaves", () => {
  const road = lane(0, 0, 0, 200);
  const car = spawnRoadUser("car", road, 0);
  const player = { ...away, x: 0, z: 24, halfWidth: 1, halfLength: 2.5 };
  let peak = 0;
  for (let frame = 0; frame < 180; frame++) {
    const previous = car.speed;
    stepRoadUser(car, [road], [car], player, 1 / 30, clear);
    peak = Math.max(peak, (previous - car.speed) * 30);
    expect(overlap(car, player)).toBe(false);
  }
  expect(peak).toBeLessThanOrEqual(6.01);
  expect(car.speed).toBeLessThan(0.05);
  run([car], [road], 4);
  expect(car.z).toBeGreaterThan(player.z);
});

it("gives the car on the right priority regardless of fleet order", () => {
  const roads = [lane(0, -60, 0, 60), lane(-60, 0, 60, 0, 1)];
  const cars = roads.map((road) => spawnRoadUser("car", road, 0.35));
  run(cars, roads, 2.3);
  expect(cars[1]!.x).toBeGreaterThan(0);
  expect(cars[0]!.z).toBeLessThan(-3);
});

it("clears four simultaneous approaches without overlap or starvation", () => {
  const roads = [
    lane(-2, -40, -2, -3, 4),
    lane(-40, 2, -3, 2, 5),
    lane(2, 40, 2, 3, 6),
    lane(40, -2, 3, -2, 7),
  ];
  const exits = [
    lane(-2, 3, -2, 200, 4),
    lane(3, 2, 200, 2, 5),
    lane(2, -3, 2, -200, 6),
    lane(-3, -2, -200, -2, 7),
  ];
  const cars = roads.map((road, i) => {
    road.end = 1;
    const exit = exits[i]!;
    road.links[0]!.turn = lane(road.b.x, road.b.y, exit.a.x, exit.a.y);
    return spawnRoadUser("car", road, 0.5);
  });
  run(cars, [...roads, ...exits], 22);
  for (const car of cars) {
    expect(car.traveled).toBeGreaterThan(30);
    expect(car.speed).toBeGreaterThan(1);
  }
});

it("keeps a wider gap at higher speed behind the player's moving car", () => {
  function gap(speed: number) {
    const road = lane(0, 0, 0, 200);
    const car = spawnRoadUser("car", road, 0);
    const player = { ...away, x: 0, z: 15, halfWidth: 1, halfLength: 2, speed };
    for (let frame = 0; frame < 360; frame++) {
      player.z += speed / 30;
      stepRoadUser(car, [road], [car], player, 1 / 30, clear);
      expect(overlap(car, player)).toBe(false);
    }
    expect(car.speed).toBeCloseTo(speed, 1);
    return player.z - car.z;
  }
  expect(gap(7)).toBeGreaterThan(gap(3));
});

it("brakes hard and honks when the player's car cuts in close, without the bodies overlapping", () => {
  const road = lane(0, 0, 0, 200);
  const car = spawnRoadUser("car", road, 0.2);
  run([car], [road], 3);
  expect(car.speed).toBeCloseTo(9);
  // Xe người chơi nằm ngang ngay trước mũi xe NPC, cách khoảng 6 m.
  const cut = { x: 0, z: car.z + car.halfLength + 6, yaw: Math.PI / 2, halfWidth: 0.9, halfLength: 2.2, speed: 0 };
  let honked = false,
    peak = 0;
  for (let frame = 0; frame < 90; frame++) {
    const previous = car.speed;
    stepRoadUser(car, [road], [car], cut, 1 / 30, clear);
    peak = Math.max(peak, (previous - car.speed) * 30);
    honked ||= car.honk;
    expect(overlap(car, cut)).toBe(false);
  }
  expect(honked).toBe(true);
  expect(peak).toBeGreaterThan(6.01);
  expect(car.speed).toBeLessThan(0.05);
});

it("reacts to the player's car ramming it: impact, stop and a short recoil", () => {
  const road = lane(0, 0, 0, 200);
  const car = spawnRoadUser("car", road, 0.5);
  car.speed = 0;
  const front = car.z + car.halfLength;
  // Xe người chơi lao ngược chiều vào mũi xe NPC với 6 m/s, vừa chạm mép.
  const ram = { x: 0, z: front + 2.2 + 0.1, yaw: Math.PI, halfWidth: 0.9, halfLength: 2.2, speed: 6 };
  const before = car.z;
  stepRoadUser(car, [road], [car], ram, 1 / 30, clear);
  expect(car.impact).toBeGreaterThan(5);
  expect(car.honk).toBe(true);
  run([car], [road], 1, { ...ram, speed: 0 });
  expect(car.z).toBeLessThan(before - 0.2);
  expect(car.speed).toBe(0);
  run([car], [road], 3);
  expect(car.z).toBeGreaterThan(before);
});

it("only stops and honks for a walking player, without counting a vehicle impact", () => {
  const road = lane(0, 0, 0, 200);
  const car = spawnRoadUser("car", road, 0.5);
  const walker = { x: 0, z: car.z + car.halfLength + 0.4, yaw: 0, halfWidth: 0.36, halfLength: 0.36, speed: 0 };
  stepRoadUser(car, [road], [car], walker, 1 / 30, clear);
  expect(car.impact).toBe(0);
  expect(car.hold).toBeGreaterThan(0);
});
