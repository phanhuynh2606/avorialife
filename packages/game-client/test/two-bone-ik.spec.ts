import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { solveTwoBone } from "../src/rider-rig";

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
    expect(hand.getWorldPosition(new THREE.Vector3()).distanceTo(target)).toBeLessThan(1e-3);
  });
});
