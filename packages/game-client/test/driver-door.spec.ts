import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { VEHICLES, type VehicleCode } from "@avoria/game-config";
import { CAR_CLIP_DURATION, driverDoorAngle, driverDoorSounds, driverSeatBlend, vehicleDriverDoor, vehicleDriverWheel, vehicleWindshield, vehicleModelUrl } from "../src/vehicles";
import { supportFootWeight, doorWristClearance } from "../src/rider-rig";
import { CAR_CLIP, MOTORBIKE_CLIP, isMountClip } from "../src/avatar/constants";

it("keeps both low-seat clips continuous with the standing and driving poses", () => {
  const glb = readFileSync(new URL("../../../apps/web/public/models/characters/vehicle-transitions.glb", import.meta.url));
  const length = glb.readUInt32LE(12);
  const data = JSON.parse(glb.toString("utf8", 20, 20 + length)) as {
    animations: { name: string; samplers: { input: number; output: number }[] }[];
    accessors: { bufferView: number; count: number; type: string; max?: number[] }[];
    bufferViews: { byteOffset: number }[];
  };
  function hips(name: string) {
    expect(isMountClip(name)).toBe(true);
    const clip = data.animations.find(a => a.name === name)!;
    const sampler = clip.samplers[0]!;
    const duration = name === MOTORBIKE_CLIP.MOUNT || name === MOTORBIKE_CLIP.DISMOUNT ? 1.5 : CAR_CLIP_DURATION;
    expect(data.accessors[sampler.input]!.max?.[0]).toBeCloseTo(duration);
    const positions = data.accessors[sampler.output]!;
    expect(positions.type).toBe("VEC3");
    return new Float32Array(glb.buffer, glb.byteOffset + 28 + length + data.bufferViews[positions.bufferView]!.byteOffset, positions.count * 3);
  }
  const base = hips(CAR_CLIP.ENTER);
  expect(hips(CAR_CLIP.EXIT)[36 * 3]).not.toEqual(base[36 * 3]);
  expect(hips(MOTORBIKE_CLIP.MOUNT).slice(-3)).toEqual(hips(MOTORBIKE_CLIP.DISMOUNT).slice(0, 3));
  for (const code of ["sport", "supercar", "supercar_ev", "coupe", "muscle", "sedan_ev"]) {
    const enter = hips(`${CAR_CLIP.ENTER}_${code}`);
    const exit = hips(`${CAR_CLIP.EXIT}_${code}`);
    expect(enter.slice(0, 3)).toEqual(base.slice(0, 3));
    expect(enter.at(-2)!).toBeLessThan(base.at(-2)!);
    expect(enter.slice(-3)).toEqual(exit.slice(0, 3));
    expect(exit.slice(-3)).toEqual(base.slice(0, 3));
  }
});

it("plants at rest and lifts smoothly in either direction", () => {
  expect(supportFootWeight(0)).toBe(1);
  expect(supportFootWeight(0.625)).toBeCloseTo(0.5);
  expect(supportFootWeight(-1.2)).toBe(0);
});

describe("cửa lái ô tô theo clip", () => {
  it("đóng lúc đầu/cuối clip, mở hết 57° ở giữa", () => {
    const open = (-57 * Math.PI) / 180;
    for (const enter of [true, false]) {
      expect(driverDoorAngle(enter, 0)).toBeCloseTo(0);
      expect(driverDoorAngle(enter, 0.8)).toBeCloseTo(open);
      expect(driverDoorAngle(enter, CAR_CLIP_DURATION)).toBeCloseTo(0);
    }
  });
  it("configures a driver door for every car and no two-wheeler", () => {
    expect(vehicleDriverDoor("car")?.stand).toEqual([1.32, -0.64]);
    for (const code of Object.keys(VEHICLES) as VehicleCode[]) {
      const wheel = vehicleDriverWheel(code);
      expect(!!wheel, code).toBe(!!vehicleDriverDoor(code));
      if (wheel) {
        const [x, y, z] = vehicleWindshield(code)!;
        expect(Math.abs(x - wheel.center[0])).toBeLessThan(wheel.radius);
        expect(y).toBeGreaterThan(wheel.center[1] + wheel.radius);
        expect(z).toBeLessThan(wheel.center[2]);
      }
      expect(vehicleDriverDoor(code) !== null, code).toBe(VEHICLES[code].kind === "car");
    }
  });

  it.each((Object.keys(VEHICLES) as VehicleCode[]).filter((code) => VEHICLES[code].kind === "car"))(
    "%s loads a versioned GLB with a driver-side hinge and four wheels",
    (code) => {
      const url = new URL(vehicleModelUrl(code), "http://localhost");
      expect(url.searchParams.get("v")).toBeTruthy();
      const glb = readFileSync(new URL(`../../../apps/web/public${url.pathname}`, import.meta.url));
      expect(glb.toString("ascii", 0, 4)).toBe("glTF");
      const { nodes, scenes, materials } = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12))) as {
        materials: { name: string }[];
        scenes: { nodes: number[] }[];
        nodes: { name?: string; mesh?: number; translation?: [number, number, number] }[];
      };
      expect(materials.map((m) => m.name)).toEqual(
        expect.arrayContaining(["Body_Paint", "Glass", "Rim", "Tire", "Interior", "Trim", "Light"]),
      );
      if (code !== "muscle" && code !== "supercar_ev") {
        const hood = nodes.findIndex((node) => node.name === "hood_view");
        expect(nodes[hood]?.mesh).toBeTypeOf("number");
        expect(scenes[0]!.nodes).not.toContain(hood);
        expect(scenes[1]?.nodes).toEqual([hood]);
      }
      const doors = nodes.filter(({ name }) => name === "door_driver");
      expect(doors).toHaveLength(1);
      expect(doors[0]?.mesh).toBeTypeOf("number");
      expect(doors[0]?.translation?.[0]).toBeGreaterThan(0);
      const opposite = nodes.filter(({ name }) => name === "door_passenger");
      expect(opposite).toHaveLength(1);
      expect(opposite[0]?.mesh).toBeTypeOf("number");
      const [x, y, z] = doors[0]!.translation!;
      expect(opposite[0]?.translation).toEqual([-x, y, z]);
      const wheels = nodes.map(({ name }) => name).filter((name) => name?.startsWith("wheel_")).sort();
      expect(wheels).toEqual(["wheel_f_l", "wheel_f_r", "wheel_r_l", "wheel_r_r"]);
    },
  );

  it("places the shared clip at the correct standing and seated endpoints", () => {
    expect(driverSeatBlend(true, 0)).toBe(0);
    expect(driverSeatBlend(true, CAR_CLIP_DURATION)).toBe(1);
    expect(driverSeatBlend(false, 0)).toBe(1);
    expect(driverSeatBlend(false, CAR_CLIP_DURATION)).toBe(0);
  });

  it("keeps the classic door clear of the trailing shoe and closes by the last frame", () => {
    const door = vehicleDriverDoor("classic")!;
    expect(driverDoorAngle(true, 1.6, door)).toBeCloseTo(-85 * Math.PI / 180);
    expect(driverDoorAngle(false, 0.35, door)).toBeCloseTo(-85 * Math.PI / 180);
    expect(driverDoorAngle(true, CAR_CLIP_DURATION, door)).toBeCloseTo(0);
  });

  describe("tiếng cửa lái", () => {
    const car = vehicleDriverDoor("car")!;
    it("một tiếng lúc cửa bắt đầu mở, một tiếng lúc đóng hẳn, hai chiều lên/xuống", () => {
      expect(driverDoorSounds(true, 0, 0.2, car)).toEqual([]);
      expect(driverDoorSounds(true, 0.2, 0.35, car)).toEqual(["door_open"]);
      expect(driverDoorSounds(true, 0.35, 0.4, car)).toEqual([]);
      expect(driverDoorSounds(true, 2.1, 2.22, car)).toEqual(["door_close"]);
      expect(driverDoorSounds(true, 2.22, CAR_CLIP_DURATION, car)).toEqual([]);
      expect(driverDoorSounds(false, 0, 0.24, car)).toEqual(["door_open"]);
      expect(driverDoorSounds(false, 0.24, 0.3, car)).toEqual([]);
      expect(driverDoorSounds(false, 2.1, 2.2, car)).toEqual(["door_close"]);
    });
    it("mốc nằm đúng biên: đã qua rồi thì frame sau không phát lại", () => {
      expect(driverDoorSounds(true, 10 / 30, 0.4, car)).toEqual([]);
      expect(driverDoorSounds(false, 65 / 30, CAR_CLIP_DURATION, car)).toEqual([]);
      expect(driverDoorSounds(true, 0, CAR_CLIP_DURATION, car)).toEqual(["door_open", "door_close"]);
    });
    it("frame bị nhảy qua cả hai mốc vẫn nghe đủ hai tiếng, không mất tiếng", () => {
      expect(driverDoorSounds(false, 0.05, 2.2, car)).toEqual(["door_open", "door_close"]);
    });
    it("xe cổ: cửa nín đến cuối clip khi lên xe, mở ngay đầu clip khi xuống xe", () => {
      const classic = vehicleDriverDoor("classic")!;
      expect(driverDoorSounds(true, 1.6, 1.7, classic)).toEqual([]);
      expect(driverDoorSounds(true, 1.7, CAR_CLIP_DURATION, classic)).toEqual(["door_close"]);
      expect(driverDoorSounds(false, 0, 0.02, classic)).toEqual(["door_open"]);
      expect(driverDoorSounds(false, 0.1, CAR_CLIP_DURATION, classic)).toEqual(["door_close"]);
    });
  });

  it("keeps the wrist on the cabin side only near the open panel", () => {
    const open = -85 * Math.PI / 180;
    expect(doorWristClearance(open, -0.017, -0.008, -0.366)).toBeCloseTo(0.123);
    expect(doorWristClearance(0, -0.017, -0.008, -0.366)).toBe(0);
    expect(doorWristClearance(open, -0.017, 0.32, -0.366)).toBe(0);
    expect(doorWristClearance(open, -0.20, -0.008, -0.366)).toBe(0);
  });
});
