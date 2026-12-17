import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { vehicleGrip } from "../src/vehicles";
import { solveHandlebarGrip, solveTwoBone } from "../src/rider-rig";

describe("solveTwoBone", () => {
  it("đưa cổ tay tới đích với cánh tay gập sẵn", () => {
    const root = new THREE.Group();
    const upper = new THREE.Object3D();
    const fore = new THREE.Object3D();
    const hand = new THREE.Object3D();
    root.add(upper);
    upper.add(fore);
    fore.add(hand);
    upper.position.set(0.2, 1.4, 0);
    fore.position.set(0, -0.28, 0.02);
    fore.rotation.x = -0.6;
    hand.position.set(0, -0.26, 0);
    root.updateMatrixWorld(true);
    const target = new THREE.Vector3(0.36, 1.08, 0.3);
    solveTwoBone(upper, fore, hand, target);
    expect(
      hand.getWorldPosition(new THREE.Vector3()).distanceTo(target),
    ).toBeLessThan(1e-3);
  });
});

describe("two-wheel handlebars", () => {
  it("keeps the palm on a distant grip while the shoulder reaches forward", () => {
    const root = new THREE.Group();
    const shoulder = new THREE.Bone();
    const upper = new THREE.Bone();
    const fore = new THREE.Bone();
    const hand = new THREE.Bone();
    const knuckle = new THREE.Bone();
    root.add(shoulder);
    shoulder.add(upper);
    upper.add(fore);
    fore.add(hand);
    hand.add(knuckle);
    upper.position.x = 0.13;
    fore.position.z = 0.19;
    fore.rotation.x = -0.6;
    hand.position.z = 0.18;
    knuckle.position.z = 0.09;
    const target = new THREE.Vector3(0.25, -0.1, 0.44);
    solveHandlebarGrip(upper, fore, hand, knuckle, target);
    const palm = hand
      .getWorldPosition(new THREE.Vector3())
      .lerp(knuckle.getWorldPosition(new THREE.Vector3()), 0.8);
    expect(palm.distanceTo(target)).toBeLessThan(0.005);
  });

  it.each(["bicycle", "ebike", "motorbike", "scooter_ev", "adventure"])(
    "matches the steering assembly on %s at both locks",
    (code) => {
      const grip = (side: 1 | -1, steer: number) =>
        vehicleGrip(code, side, steer, 0, new THREE.Vector3());
      const left = grip(1, 1);
      const right = grip(-1, -1);
      expect(left.distanceTo(right.setX(-right.x))).toBeLessThan(1e-6);
      const travel = left.distanceTo(grip(1, 0));
      if (code === "adventure") expect(travel).toBe(0);
      else expect(travel).toBeGreaterThan(0.08);
    },
  );
});
