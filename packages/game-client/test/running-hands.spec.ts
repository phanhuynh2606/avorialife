import { expect, it } from "vitest";
import { AnimationClip, AnimationMixer, Vector3 } from "three/webgpu";
import { relaxRunningHands } from "../src/avatar/PresetAvatar";
import { loadGaitGlb, MODELS } from "./gait-mesh";

it.each(["male_01", "male_02", "female_01", "female_02"])(
  "khép hờ ngón theo rig riêng và không xoắn cổ tay: %s",
  async (preset) => {
    const { scene } = await loadGaitGlb(new URL(`${preset}.glb`, MODELS));
    const hands = ["Left", "Right"].map((side) => {
      const hand = scene.getObjectByName(`mixamorig${side}Hand`)!;
      return {
        hand,
        rest: hand.quaternion.clone(),
        tips: ["Thumb", "Index", "Middle", "Ring", "Pinky"].map((digit) => {
          const tip = scene.getObjectByName(`mixamorig${side}Hand${digit}3`)!
            .children[0]!;
          return {
            tip,
            reach: tip
              .getWorldPosition(new Vector3())
              .distanceTo(hand.getWorldPosition(new Vector3())),
          };
        }),
      };
    });
    const clip = new AnimationClip("run", 0.7, []);
    relaxRunningHands(clip, scene);
    expect(clip.tracks).toHaveLength(30);
    expect(
      clip.tracks.every((track) =>
        Array.from(track.values).every(Number.isFinite),
      ),
    ).toBe(true);
    const mixer = new AnimationMixer(scene);
    mixer.clipAction(clip).play();
    mixer.setTime(0.2);
    scene.updateMatrixWorld(true);
    for (const { hand, rest, tips } of hands) {
      expect(hand.quaternion.toArray()).toEqual(rest.toArray());
      for (const { tip, reach } of tips) {
        expect(
          tip
            .getWorldPosition(new Vector3())
            .distanceTo(hand.getWorldPosition(new Vector3())),
        ).toBeLessThan(reach * 0.98);
      }
    }
    mixer.stopAllAction();
  },
);
