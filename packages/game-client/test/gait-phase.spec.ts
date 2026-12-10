import { describe, expect, it } from "vitest";
import {
  AnimationClip,
  Group,
  Bone,
  Quaternion,
  QuaternionKeyframeTrack,
  Vector3,
} from "three/webgpu";
import { matchGaitPhase } from "../src/avatar/gait-phase";

it("vào đúng chân trụ khi đổi dáng thay vì khởi động lại vòng bước", () => {
  const model = new Group();
  const bone = new Bone();
  bone.name = "mixamorigLeftUpLeg";
  model.add(bone);
  const pose = (angle: number) =>
    new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), angle);
  bone.quaternion.copy(pose(-0.5));
  const clip = new AnimationClip("walk", 1, [
    new QuaternionKeyframeTrack(
      `${bone.name}.quaternion`,
      [0, 0.5, 1],
      [...pose(0.5).toArray(), ...pose(-0.5).toArray(), ...pose(0.5).toArray()],
    ),
  ]);
  expect(matchGaitPhase(model, clip, "run")).toBeCloseTo(0.5, 2);
  expect(matchGaitPhase(model, clip, "vault")).toBe(0);
  expect(matchGaitPhase(model, new AnimationClip("idle", 1, []), "walk")).toBe(
    0,
  );
});
