import { expect, it } from "vitest";
import {
  AUDIO_CONFIG,
  crossedFootstepPhase,
  selectFootstepSound,
  shouldPlayVehicleBrake,
} from "../src/audio";
import {
  HANOI_EAST_FISHING_ACCESS,
  HANOI_FISHING_ACCESS,
  serviceLots,
} from "../src/hanoi-layout";
import { LAKE_BOARDWALK_GATE } from "../src/hanoi-lake-boardwalk";
import { HANOI_MAP } from "../src/hanoi-map";
import { toHanoiWorld } from "../src/hanoi-world";

it("selects step sounds from the scene and mapped Hanoi surfaces", () => {
  const [x, y] = serviceLots.quan_an_vat;
  expect(selectFootstepSound("farm", { x: 0, y: 0 })).toBe("step_dirt");
  expect(selectFootstepSound("interior", { x: 0, y: 0 })).toBe("step_wood");
  expect(selectFootstepSound("city", toHanoiWorld({ x, y }))).toBe("step_road");
  const road = HANOI_MAP.roads.find(({ kind }) => kind === "primary")!;
  const [a, b] = road.line;
  expect(
    selectFootstepSound(
      "city",
      toHanoiWorld({ x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 }),
    ),
  ).toBe("step_road");
  expect(selectFootstepSound("city", toHanoiWorld({ x: 51, y: 34 }))).toBe(
    "step_dirt",
  );
  for (const point of [
    LAKE_BOARDWALK_GATE,
    HANOI_FISHING_ACCESS.stations[0]!,
    HANOI_EAST_FISHING_ACCESS.stations[0]!,
  ]) {
    expect(selectFootstepSound("city", toHanoiWorld(point))).toBe("step_wood");
  }
});

it("detects foot contacts across loop boundaries and ignores an unchanged phase", () => {
  expect(crossedFootstepPhase("walk", 0.26, 0.28)).toBe(true);
  expect(crossedFootstepPhase("walk", 0.75, 0.02)).toBe(true);
  expect(crossedFootstepPhase("walk", 0.99, 0.02)).toBe(false);
  expect(crossedFootstepPhase("run", 0.3, 0.3)).toBe(false);
  expect(crossedFootstepPhase("idle", 0.2, 0.9)).toBe(false);
});

it("requires high speed, strong braking and an expired cooldown", () => {
  const {
    brakeMinSpeedMps: speed,
    brakeMinDecelerationMps2: deceleration,
    brakeCooldownMs: cooldown,
  } = AUDIO_CONFIG;
  expect(shouldPlayVehicleBrake(speed, deceleration, cooldown)).toBe(true);
  expect(shouldPlayVehicleBrake(-speed, deceleration, cooldown)).toBe(true);
  expect(shouldPlayVehicleBrake(speed - 0.1, deceleration, cooldown)).toBe(
    false,
  );
  expect(shouldPlayVehicleBrake(speed, deceleration - 0.1, cooldown)).toBe(
    false,
  );
  expect(shouldPlayVehicleBrake(speed, deceleration, cooldown - 1)).toBe(false);
});
