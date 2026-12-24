import { expect, it, vi } from "vitest";
import * as controls from "../src/hanoi/drive-controls";
import { Euler, PerspectiveCamera, Vector3 } from "three/webgpu";
import { beginImpactShot, frameImpact, impactTime, NO_SHOT } from "../src/hanoi/impact-camera";
import { createPool } from "../src/vehicles/TireTrails";
import { applyRock, brakeEffects, brakeLight, cameraShake, impactRock, impactSmoke, INITIAL_VISUALS, QUIET, signalImpact } from "../src/hanoi/ambient-effects";
import { SHIPPER_CONFIG, SIGNAL_PHASE, signalPhase, HANOI_VEHICLE_FOOTPRINTS, maxUpgradeLevel, toHanoiWorld, vehicleSpeed, VEHICLES, type HanoiAmbientTrack } from "@avoria/game-config";
import { setDynamicGroup, vehicleHitsDynamic } from "../src/dynamic-colliders";
import { moveCityVehicle } from "../src/hanoi/vehicle-motion";
import {
  ambientDensity,
  countStreetPlayers,
  overlap,
  spawnRoadUser,
  stepRoadUser,
  type RoadUser,
} from "../src/hanoi/ambient-traffic";

it("lets each real player replace one bot of the same kind", () => {
  expect(countStreetPlayers([])).toEqual({ walker: 0, motorbike: 0, car: 0 });
  expect(
    countStreetPlayers([
      {},
      { riding: false, vehicle: "scooter" },
      { riding: true, vehicle: "bicycle" },
      { riding: true, vehicle: Object.keys(VEHICLES).find((code) => VEHICLES[code]!.kind === "car")! },
    ]),
  ).toEqual({ walker: 2, motorbike: 1, car: 1 });
});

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
it("queues without overlap on yellow and red, then releases on green", () => {
  const road = lane(0, 0, 0, 100);
  road.signal = { axis: 0, offset: 60 };
  const car = spawnRoadUser("car", road, 0.35);
  const bike = spawnRoadUser("motorbike", road, 0.24);
  const tail = spawnRoadUser("car", road, 0.12);
  const traffic = [car, bike, tail];
  const advance = (at: number) => {
    const stopped = [0, 1].map(axis =>
      signalPhase(at, axis, SHIPPER_CONFIG.trafficSignals) !== SIGNAL_PHASE.GREEN
    );
    for (const actor of traffic)
      stepRoadUser(actor, [road], traffic, away, MAX_FRAME, clear, stopped);
  };
  for (let frame = 0; frame < 800; frame++) {
    advance(30000 + frame * MAX_FRAME * 1000);
    if (frame === 59) expect(car.offset + car.halfLength).toBeLessThan(60);
    expect(overlap(car, bike) || overlap(bike, tail)).toBe(false);
  }
  expect(car.offset + car.halfLength).toBeCloseTo(59.5);
  for (const a of traffic) expect(a.speed).toBeLessThan(0.01);
  for (let frame = 0; frame < 100; frame++)
    advance(70000 + frame * MAX_FRAME * 1000);
  for (const a of traffic) expect(a.offset).toBeGreaterThan(60);
});

it("looks ahead to connector and next lane, clearing vehicles already across", () => {
  const first = lane(0, 0, 0, 40, 1),
    next = lane(0, 44, 0, 100, 0);
  const turn = lane(0, 40, 0, 44);
  first.links[0]!.turn = turn;
  for (const leg of [next, turn]) {
    leg.signal = { axis: 1, offset: 1 };
    const car = spawnRoadUser("car", first, 0.5);
    for (let i = 0; i < 100; i++)
      stepRoadUser(car, [first, next], [car], away, MAX_FRAME, clear, [
        false,
        true,
      ]);
    expect(car.z + car.halfLength).toBeCloseTo(leg.a.y + 0.5);
    delete leg.signal;
  }
  first.signal = { axis: 0, offset: 22 };
  const passing = spawnRoadUser("car", first, 0.5);
  stepRoadUser(passing, [first, next], [passing], away, MAX_FRAME, clear, [
    true,
    false,
  ]);
  expect(passing.speed).toBeGreaterThan(0);
});

const CAR = "supercar";
const MAX_FRAME = 0.05;
const MAX_PENETRATION = 0.1;
const CONTACT_POINT = toHanoiWorld({ x: 130, y: 420 });
const MAX_SPEED = vehicleSpeed(CAR, 1, undefined, { engine: maxUpgradeLevel() });
const CASES = [
  ["đối đầu", Math.PI],
  ["chéo", 3 * Math.PI / 4],
  ["đuôi", 0],
] as const;

function crashAtMaxSpeed(yaw: number, gap: number) {
  const [halfWidth, rear, front] = HANOI_VEHICLE_FOOTPRINTS[CAR]!;
  const dx = Math.sin(yaw), dz = Math.cos(yaw);
  const track = lane(-dx, -dz, dx, dz);
  const npc = spawnRoadUser("car", track, 0.5);
  // Đặt góc gần nhất của xe chéo ngay trước tâm mũi siêu xe.
  const corner = yaw === CASES[1][1] ? dx * npc.halfLength + dz * npc.halfWidth : 0;
  const reach = Math.abs(dz) * npc.halfLength + Math.abs(dx) * npc.halfWidth;
  npc.x = CONTACT_POINT.x - corner;
  npc.z = CONTACT_POINT.y + reach;
  for (const point of [track.a, track.b]) {
    point.x += npc.x;
    point.y += npc.z;
  }
  let pose = { x: CONTACT_POINT.x, y: CONTACT_POINT.y - front - gap, yaw: 0 };
  let previous = Math.max(0, -gap);
  try {
    for (let frame = 0; frame < 1 / MAX_FRAME; frame++) {
      setDynamicGroup("ambient", [{
        kind: "box", x: npc.x, z: npc.z, yaw: npc.yaw,
        halfL: npc.halfWidth, halfD: npc.halfLength, height: 1.65,
      }]);
      if (!frame) expect(vehicleHitsDynamic(pose, CAR)).toBe(gap < 0);
      // Ép ga tối đa mỗi bước để kiểm tra xe không xuyên tiếp trong thời gian NPC đứng chờ.
      const to = { ...pose, y: pose.y + MAX_SPEED * MAX_FRAME };
      const motion = moveCityVehicle(pose, to, CAR, false);
      pose = motion.pose;
      const contact = "npcContact" in motion && motion.npcContact;
      const player = {
        x: pose.x, z: pose.y + (front - rear) / 2, yaw: pose.yaw, halfWidth,
        halfLength: (front + rear) / 2, speed: contact ? MAX_SPEED : MAX_SPEED * motion.speedScale,
      };
      const depth = Math.max(0, pose.y + front - (npc.z - reach));
      expect(depth).toBeLessThanOrEqual(MAX_PENETRATION);
      expect(depth).toBeLessThanOrEqual(previous);
      previous = depth;
      stepRoadUser(npc, [track], [npc], player, MAX_FRAME, clear);
      expect(overlap(npc, player)).toBe(false);
      if (!frame) {
        expect(contact).toBe(true);
        expect(motion.speedScale).toBeLessThan(1);
        expect(npc.impact).toBeGreaterThan(0);
      } else expect(npc.impact).toBe(0);
    }
  } finally {
    setDynamicGroup("ambient", []);
  }
}

it.each(CASES)("siêu xe nâng tối đa đâm %s từ ngoài hộp", (_, yaw) => {
  crashAtMaxSpeed(yaw, 0.5);
});

it.each(CASES)("siêu xe nâng tối đa đâm %s khi đã lồng 1 cm", (_, yaw) => {
  crashAtMaxSpeed(yaw, -0.01);
});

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
    if ((previous - car.speed) * 30 > 6.01) expect(car.skidding).toBe(true);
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
  expect(car.skidding).toBe(false);
  expect(car.honk).toBe(true);
  run([car], [road], 1, { ...ram, speed: 0 });
  expect(car.z).toBeLessThan(before - 0.2);
  expect(car.speed).toBe(0);
  run([car], [road], 3);
  expect(car.z).toBeGreaterThan(before);
});

it.each(["car", "motorbike"] as const)("samples both rear tracks in world space for %s and breaks them at 3 m/s", (kind) => {
  const actor = { ...spawnRoadUser(kind, lane(0, 0, 0, 200), 0), ...INITIAL_VISUALS, skidding: true, speed: 8 };
  const pool = createPool();
  const origin = new Vector3(30, 0, -50);
  actor.yaw = Math.PI / 2;
  brakeEffects(actor, pool, origin, 0.05);
  expect(actor.dip).toBeGreaterThan(0);
  const marks = pool.slots.filter((s) => s.mark);
  expect(marks).toHaveLength(2);
  expect(marks[0]!.center.x).toBeCloseTo(29.8 - actor.halfLength * 0.65);
  expect(marks[0]!.center.z).toBeGreaterThan(-50);
  expect(marks[1]!.center.z).toBeLessThan(-50);
  expect(pool.slots.filter((s) => !s.mark && s.age === 0)).toHaveLength(2);
  actor.speed = 3;
  brakeEffects(actor, pool, origin, 0.05);
  actor.speed = 8;
  actor.x += 1;
  brakeEffects(actor, pool, origin, 0.05);
  const resumed = pool.slots.filter((s) => s.mark);
  expect(resumed).toHaveLength(4);
  expect(resumed[2]!.center.x - marks[0]!.center.x).toBeCloseTo(1);
});

it("scales impact smoke at the midpoint and rocks the vehicles in opposite directions", () => {
  const actor = spawnRoadUser("car", lane(0, 0, 0, 200), 0);
  const player = { x: 2, z: 0, yaw: 0 };
  for (const [speed, count] of [[2, 2], [30, 6]] as const) {
    const pool = createPool(true);
    actor.impact = speed;
    impactSmoke(pool, actor, player, new Vector3(10, 0, 20));
    const smoke = pool.slots.filter((s) => s.age === 0 && !s.spray);
    expect(smoke).toHaveLength(count);
    expect(smoke.reduce((sum, s) => sum + s.center.x, 0) / count).toBeCloseTo(11);
  }
  const rock = { ...INITIAL_VISUALS };
  impactRock(rock, actor, player, 8, 1);
  const rotation = new Euler();
  applyRock(rotation, 0, 0, rock, 1);
  expect(rotation.z).toBeLessThan(0);
  impactRock(rock, player, actor, 8, 1);
  expect(rock.roll).toBeCloseTo(-rotation.z);
  applyRock(rotation, 0, 0, rock, 1.6);
  expect(rotation.z).toBe(0);
});

it("flashes twice per second only during vehicle contact hold, even without a tire pool", () => {
  const car = { ...spawnRoadUser("car", lane(0,0,0,200), 0), ...INITIAL_VISUALS, hold: 1 };
  expect(brakeLight(car, false, 1)).toBe(false);
  car.rockStart = 1;
  expect([1, 1.25, 1.5, 1.75].map(t => brakeLight(car, false, t))).toEqual([true, false, true, false]);
  car.hold = 0;
  car.skidding = true;
  brakeEffects(car, null, new Vector3(), 0.05);
  expect(car.dip).toBeGreaterThan(0);
  expect(brakeLight(car, false, 2)).toBe(false);
});

it("caps camera shake, ignores a weaker duplicate and settles after 250 ms", () => {
  const state = { ...QUIET };
  signalImpact(state, 6, 0);
  const half = cameraShake(state, 0);
  signalImpact(state, 30, 1);
  signalImpact(state, 2, 1.05);
  expect(cameraShake(state, 1)).toBeCloseTo(2 * half);
  expect(half).toBeGreaterThan(0);
  expect(cameraShake(state, 1.25)).toBe(0);
});

it("keeps simulation time independent from the speed-based impact shot and releases the camera", () => {
  const player = new Vector3(30, 0, 40);
  const camera = new PerspectiveCamera(55, 1.6);
  camera.position.set(34, 2, 34);
  const target = new Vector3();
  const shot = { ...NO_SHOT };
  expect(beginImpactShot(shot, player, 0, 30, 45, 4, 0)).toBe(1);
  expect(frameImpact(shot, camera, target, player, 0, 0, false)).toBe(false);
  const medium = beginImpactShot(shot, player, 0, 30, 45, 6, 0);
  const fast = beginImpactShot(shot, player, 0, 30, 45, 12, 1);
  expect(impactTime(0.1, fast)).toBeLessThan(impactTime(0.1, medium));
  expect(impactTime(0.1, medium)).toBeLessThan(0.1);
  expect(frameImpact(shot, camera, target, player, 0, 1, true)).toBe(true);
  expect(target.toArray()).toEqual([30, 0.85, 42.5]);
  const start = camera.position.clone();
  frameImpact(shot, camera, target, player, 0, 1.7, true);
  expect(camera.position.y).toBeGreaterThan(start.y);
  expect(camera.position.z).toBeGreaterThan(start.z);
  expect(player.toArray()).toEqual([30, 0, 40]);
  expect(frameImpact(shot, camera, target, player, 0, 2.5, true)).toBe(false);
  beginImpactShot(shot, player, 0, 30, 45, 12, 3);
  expect(frameImpact(shot, camera, target, player.setX(35), 0, 3.1, false)).toBe(false);
});

it("respects reduced motion and tolerates unavailable gamepad vibration", () => {
  const state = { ...QUIET };
  const playEffect = vi.fn().mockRejectedValue(new Error("disconnected"));
  const pad = { connected: true, mapping: "standard", vibrationActuator: { playEffect } };
  const preferences = vi.spyOn(controls, "drivingPreferences");
  vi.stubGlobal("navigator", { getGamepads: () => [pad] });
  vi.stubGlobal("document", { hasFocus: () => true });
  try {
    preferences.mockReturnValue({ ...controls.DEFAULT_DRIVING, reduceMotion: true });
    expect(beginImpactShot({ ...NO_SHOT }, new Vector3(), 0, 1, 2, 20, 0)).toBe(1);
    signalImpact(state, 9, 0);
    expect(cameraShake(state, 0)).toBe(0);
    expect(playEffect).not.toHaveBeenCalled();
    preferences.mockReturnValue(controls.DEFAULT_DRIVING);
    signalImpact(state, 9, 1);
    expect(playEffect).toHaveBeenCalledWith("dual-rumble", {
      duration: 250, strongMagnitude: 0.75, weakMagnitude: 0.75,
    });
  } finally {
    preferences.mockRestore();
    vi.unstubAllGlobals();
  }
});

it("only stops and honks for a walking player, without counting a vehicle impact", () => {
  const road = lane(0, 0, 0, 200);
  const car = spawnRoadUser("car", road, 0.5);
  const walker = { x: 0, z: car.z + car.halfLength + 0.4, yaw: 0, halfWidth: 0.36, halfLength: 0.36, speed: 0 };
  stepRoadUser(car, [road], [car], walker, 1 / 30, clear);
  expect(car.impact).toBe(0);
  expect(car.hold).toBeGreaterThan(0);
});
