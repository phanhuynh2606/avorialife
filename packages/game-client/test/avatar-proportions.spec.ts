import { describe, expect, it } from "vitest";
import * as THREE from "three/webgpu";
import { prepareAvatarArmProportions } from "../src/avatar-proportions";

describe("Avatar arm proportions", () => {
  it("shortens both arm segments through animation while preserving hand size and source clips", () => {
    const root = new THREE.Group();
    const arm = new THREE.Bone();
    arm.name = "mixamorigLeftArm";
    const elbow = new THREE.Bone();
    elbow.name = "mixamorigLeftForeArm";
    elbow.position.y = 0.21;
    const hand = new THREE.Bone();
    hand.name = "mixamorigLeftHand";
    hand.position.y = 0.19;
    root.add(arm);
    arm.add(elbow);
    elbow.add(hand);
    const source = new THREE.AnimationClip("walk", 1, [
      new THREE.VectorKeyframeTrack(
        `${arm.name}.scale`,
        [0, 1],
        [1, 1, 1, 1, 1, 1],
      ),
      new THREE.VectorKeyframeTrack(
        `${hand.name}.scale`,
        [0, 1],
        [1, 1, 1, 1, 1, 1],
      ),
    ]);
    const [clip] = prepareAvatarArmProportions(root, [source]);
    // React StrictMode/cache reuse must not shorten the same scene twice.
    prepareAvatarArmProportions(root, [source]);
    const mixer = new THREE.AnimationMixer(root);
    mixer.clipAction(clip!).play();
    for (const delta of [0, 0.3, 0.8]) {
      mixer.update(delta);
      root.updateMatrixWorld(true);
      const shoulderAt = arm.getWorldPosition(new THREE.Vector3());
      const elbowAt = elbow.getWorldPosition(new THREE.Vector3());
      const handAt = hand.getWorldPosition(new THREE.Vector3());
      expect(shoulderAt.distanceTo(elbowAt)).toBeCloseTo(0.21 * 0.72);
      expect(elbowAt.distanceTo(handAt)).toBeCloseTo(0.19 * 0.72);
      expect(hand.getWorldScale(new THREE.Vector3()).x).toBeCloseTo(1);
      expect(hand.getWorldScale(new THREE.Vector3()).y).toBeCloseTo(1);
      expect(hand.getWorldScale(new THREE.Vector3()).z).toBeCloseTo(1);
    }
    expect(Array.from(source.tracks[0]!.values)).toEqual([1, 1, 1, 1, 1, 1]);
    mixer.stopAllAction();
  });
});
