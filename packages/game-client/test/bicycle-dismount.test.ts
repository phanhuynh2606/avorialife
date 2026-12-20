import { describe, expect, it, vi } from "vitest";
import { Vector3 } from "three/webgpu";
import {
  VEHICLES,
  isPathWalkable,
  isWalkable,
  sweepHanoiVehicle,
  type VehicleCode,
} from "@avoria/game-config";
import {
  bicycleClipShift,
  clearExitPoint,
  bicycleStandX,
  mountFromStand,
  pickDismountSpot,
  useBicycleTransition,
} from "../src/hooks/use-bicycle-transition";
import { bodyHitsParkedVehicle, cityWalkable } from "../src/player-walk";
import { bodyHitsDynamic, setDynamicGroup } from "../src/dynamic-colliders";
import { vehicleDriverDoor } from "../src/vehicles";
import { setBenchSeats } from "../src/hanoi/hanoi-benches";

describe("vehicle dismount", () => {
  const pose = { x: 10, z: 20, yaw: 0 };
  const door = [1.25, -0.5] as const;
  const probeX = 1.5;
  const open = () => true;

  it.each([
    ["Hanoi lake", 434.34, 221.92, Math.PI],
    ["flower shop wall", 73.52224, 496.93574, 0.361134],
  ] as const)("uses the server-walkable side at the %s", (_, x, z, yaw) => {
    const parked = { x, y: z, yaw };
    expect(sweepHanoiVehicle(parked, parked, "sport").hit).toBeNull();
    const offset = vehicleDriverDoor("sport")!.stand;
    const left = pickDismountSpot(
      { x, z, yaw },
      offset,
      bicycleStandX("sport"),
      open,
      open,
    )!;
    expect(isWalkable({ x: left.x, y: left.z })).toBe(false);
    const landing = pickDismountSpot(
      { x, z, yaw },
      offset,
      bicycleStandX("sport"),
    );
    expect(landing?.side).toBe(-1);
    expect(isPathWalkable(parked, { x: landing!.x, y: landing!.z })).toBe(true);
  });

  it("reuses the parked pose when remounting from the opposite door", () => {
    const stand = pickDismountSpot(
      pose,
      door,
      probeX,
      (x) => x < pose.x,
      open,
    )!;
    const parked = {
      vehicle: "sport",
      mount: false,
      bike: pose,
      stand,
      side: stand.side,
    } as const;
    expect(mountFromStand(stand, Math.PI, "sport", door, parked)).toMatchObject(
      {
        bike: pose,
        side: -1,
        mount: true,
      },
    );
    expect(
      mountFromStand({ ...stand, x: 0 }, 0, "sport", door, parked).bike,
    ).not.toEqual(pose);
  });

  it("rejects a landing occupied by a passing car during the clip", () => {
    const free = (x: number, z: number) => !bodyHitsDynamic(x, z, 0.3);
    const spot = pickDismountSpot(pose, door, probeX, free, open)!;
    const car = {
      kind: "box" as const,
      x: 12.4,
      z: 19.5,
      halfL: 1,
      halfD: 2,
      yaw: 0,
      height: 1.5,
    };
    try {
      setDynamicGroup("passing", [car]);
      expect(clearExitPoint(spot.x, spot.z, free)).toBe(false);
      expect(pickDismountSpot(pose, door, probeX, free, open)?.side).toBe(-1);
      setDynamicGroup("passing", [car, { ...car, x: 7.6 }]);
      expect(pickDismountSpot(pose, door, probeX, free, open)).toBeNull();
    } finally {
      setDynamicGroup("passing", []);
    }
  });

  it.each(Object.keys(VEHICLES) as VehicleCode[])(
    "ends outside parked %s on both sides",
    (code) => {
      const car = vehicleDriverDoor(code);
      const offset = car?.stand ?? ([bicycleStandX(code), 0] as const);
      const parked = { ...pose, yaw: Math.PI / 3, code };
      for (const side of [1, -1]) {
        const spot = pickDismountSpot(
          parked,
          offset,
          bicycleStandX(code),
          (x, z) =>
            side *
              ((x - pose.x) * Math.cos(parked.yaw) -
                (z - pose.z) * Math.sin(parked.yaw)) >
            0,
          open,
        );
        expect(spot?.side).toBe(side);
        expect(bodyHitsParkedVehicle(spot!.x, spot!.z, parked)).toBe(false);
      }
      if (!car) {
        const moto = VEHICLES[code]?.kind === "motorbike";
        const duration = moto ? 1.5 : 22 / 24;
        expect((moto ? 0.908 : 0.36) + bicycleClipShift(code, false, duration)).toBeCloseTo(
          offset[0],
        );
        expect(bicycleClipShift(code, true, duration)).toBe(0);
      }
    },
  );

  it("avoids benches on either side even on open ground", () => {
    const left = { x: 11.25, z: 19.5, yaw: 0 };
    try {
      setBenchSeats([left]);
      expect(pickDismountSpot(pose, door, probeX, open, open)?.side).toBe(-1);
      setBenchSeats([left, { ...left, x: 8.75 }]);
      expect(pickDismountSpot(pose, door, probeX, open, open)).toBeNull();
    } finally {
      setBenchSeats([]);
    }
  });

  it("prefers the driver door when both sides are clear", () => {
    expect(pickDismountSpot(pose, door, probeX, open, open)).toEqual({
      x: 11.25,
      z: 19.5,
      side: 1,
    });
  });

  it("uses the right side when a wall blocks the left exit", () => {
    expect(pickDismountSpot(pose, door, probeX, (x) => x < 11.5, open)).toEqual(
      {
        x: 8.75,
        z: 19.5,
        side: -1,
      },
    );
  });

  it("checks obstacles between the seat and clear endpoints", () => {
    const clear = (x: number) => Math.abs(x - 10.75) > 0.2;
    expect(pickDismountSpot(pose, door, probeX, clear, open)?.side).toBe(-1);
  });

  it("returns null when both exits are blocked", () => {
    expect(pickDismountSpot(pose, door, probeX, () => false)).toBeNull();
  });

  it("rotates the door offset with the vehicle", () => {
    expect(
      pickDismountSpot(
        { ...pose, yaw: Math.PI / 2 },
        door,
        probeX,
        (_x, z) => z < 20,
        open,
      ),
    ).toEqual({
      x: 9.5,
      z: 18.75,
      side: 1,
    });
  });
});

// game-client has no react-dom, so the real hook runs on a small hook store instead of a renderer.
const store = vi.hoisted(() => ({
  slots: [] as unknown[],
  cursor: 0,
  effects: [] as (() => void)[],
}));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useState: <T>(init: T | (() => T)) => {
    const i = store.cursor++;
    if (!(i in store.slots))
      store.slots[i] = typeof init === "function" ? init() : init;
    return [
      store.slots[i] as T,
      (next: T | ((prev: T) => T)) => {
        store.slots[i] =
          typeof next === "function" ? next(store.slots[i] as T) : next;
      },
    ];
  },
  useRef: <T>(value: T) =>
    (store.slots[store.cursor++] ??= { current: value }) as { current: T },
  useEffect: (effect: () => void) => {
    store.effects.push(effect);
  },
}));

describe("vehicle transition hook", () => {
  const at = (x: number, z: number) => new Vector3(x, 0, z);
  const car = {
    kind: "box" as const,
    x: 4.733,
    z: 40,
    halfL: 1,
    halfD: 2,
    yaw: 0,
    height: 1.5,
  };
  let riding = true;
  let bicycle: ReturnType<typeof useBicycleTransition>;
  let render = () => {};
  function start(vehicle: VehicleCode, standOffset?: [number, number]) {
    store.slots = [];
    store.cursor = 0;
    store.effects = [];
    riding = true;
    render = () => {
      store.cursor = 0;
      bicycle = useBicycleTransition(
        true,
        vehicle,
        (on) => (riding = on),
        standOffset,
      );
    };
    render();
    store.effects.forEach((effect) => effect());
    render();
  }
  // A state change only shows up on the next render, as in React.
  const update = () => render();

  it("keeps riding when a moving obstacle takes the landing during the clip", () => {
    const road = { x: 4, z: 40, yaw: 0 };
    try {
      start("bicycle");
      bicycle.toggle(true, false);
      expect(bicycle.advance(at(road.x, road.z), 0, true, 0)).toMatchObject({
        started: true,
        transition: { mount: false, side: 1, stand: { x: 4.733, z: 40 } },
      });
      update();
      setDynamicGroup("passing", [car]);
      expect(cityWalkable(4.733, 40)).toBe(false);
      expect(cityWalkable(3.267, 40)).toBe(true);
      const pos = at(road.x, road.z);
      expect(bicycle.finish(pos)).toBe("blocked");
      update();
      expect(pos).toEqual(at(road.x, road.z));
      expect(riding).toBe(true);
      expect(bicycle.transition).toBeNull();
      expect(bicycle.parked).toBeNull();
      setDynamicGroup("passing", [{ ...car, x: 10 }]);
      bicycle.toggle(true, false);
      expect(bicycle.advance(pos, 0, true, 0).started).toBe(true);
      update();
      expect(bicycle.finish(pos)).toBeUndefined();
      update();
      expect(pos.x).toBeCloseTo(4.733);
      expect(riding).toBe(false);
    } finally {
      setDynamicGroup("passing", []);
    }
  });

  it("lands normally when the obstacle has passed before the clip ends", () => {
    const pos = at(4, 40);
    try {
      start("bicycle");
      bicycle.toggle(true, false);
      bicycle.advance(pos, 0, true, 0);
      update();
      setDynamicGroup("passing", [car]);
      setDynamicGroup("passing", [{ ...car, x: 10 }]);
      expect(bicycle.finish(pos)).toBeUndefined();
      update();
      expect(pos.x).toBeCloseTo(4.733);
      expect(riding).toBe(false);
      expect(bicycle.parked).toEqual({ x: 4, z: 40, yaw: 0 });
    } finally {
      setDynamicGroup("passing", []);
    }
  });

  it("remounts from the right-side landing beside the shop wall on the parked pose", () => {
    const wall = { x: 73.52224, z: 496.93574, yaw: 0.361134 };
    const pos = at(wall.x, wall.z);
    start("sport", vehicleDriverDoor("sport")!.stand);
    bicycle.toggle(true, false);
    bicycle.advance(pos, wall.yaw, true, 0);
    update();
    expect(bicycle.transition?.side).toBe(-1);
    expect(bicycle.finish(pos)).toBeUndefined();
    update();
    expect(bicycle.parked).toEqual(wall);
    bicycle.toggle(false, true);
    expect(bicycle.advance(pos, wall.yaw, false, 0)).toMatchObject({
      started: true,
      transition: { mount: true, side: -1, bike: wall },
    });
    update();
    expect(bicycle.finish(pos)).toBeUndefined();
    update();
    expect([pos.x, pos.z, pos.y]).toEqual([wall.x, wall.z, 0]);
    expect(riding).toBe(true);
    expect(bicycle.parked).toBeNull();
  });

  it("sits on directly when a narrow spot leaves no room for the footprint", () => {
    expect(cityWalkable(721, 1)).toBe(true);
    start("sport", vehicleDriverDoor("sport")!.stand);
    riding = false;
    bicycle.toggle(false, true);
    expect(bicycle.advance(at(721, 1), 1.9635, false, 0)).toMatchObject({
      started: false,
      transition: null,
    });
    update();
    expect(riding).toBe(true);
    expect(bicycle.transition).toBeNull();
  });
});
