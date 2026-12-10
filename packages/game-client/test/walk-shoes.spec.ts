import { describe, expect, it } from "vitest";
import {
  AnimationClip,
  AnimationMixer,
  Bone,
  BoxGeometry,
  Float32BufferAttribute,
  Group,
  MeshBasicMaterial,
  Quaternion,
  QuaternionKeyframeTrack,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
  VectorKeyframeTrack,
} from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { plantMovingShoes } from "../src/avatar/PresetAvatar";

describe("đế giày khi đi bộ", () => {
  it("nằm phẳng khi chân trụ nhưng vẫn giữ góc gót ở nhịp rời đất", () => {
    const model = new Group();
    const hips = new Bone();
    hips.name = "mixamorigHips";
    const bones = [hips];
    const feet: Bone[] = [];
    const tracks = [
      new VectorKeyframeTrack(
        `${hips.name}.position`,
        [0, 1],
        [0, 0, 0, 0, 0, 0],
      ),
    ];
    const shoes = ["Left", "Right"].map((side, i) => {
      const ankle = new Bone();
      ankle.name = `mixamorig${side}Foot`;
      ankle.position.set(i === 0 ? 0.105 : -0.105, 0.1, 0);
      hips.add(ankle);
      const toe = new Bone();
      toe.name = `mixamorig${side}ToeBase`;
      toe.position.z = 0.12;
      ankle.add(toe);
      const joint = bones.length;
      bones.push(ankle, toe);
      feet.push(ankle);
      const shoe = new BoxGeometry(0.1, 0.1, 0.25).translate(
        ankle.position.x,
        0.05,
        0.05,
      );
      const count = shoe.attributes.position.count;
      shoe.setAttribute(
        "skinIndex",
        new Uint16BufferAttribute(
          Array.from({ length: count }, () => [joint, 0, 0, 0]).flat(),
          4,
        ),
      );
      shoe.setAttribute(
        "skinWeight",
        new Float32BufferAttribute(
          Array.from({ length: count }, () => [1, 0, 0, 0]).flat(),
          4,
        ),
      );
      return shoe;
    });
    const mesh = new SkinnedMesh(
      mergeGeometries(shoes),
      new MeshBasicMaterial(),
    );
    model.add(hips, mesh);
    model.updateMatrixWorld(true);
    mesh.bind(new Skeleton(bones));
    const tilt = new Quaternion().setFromAxisAngle(
      new Vector3(1, 0, 1).normalize(),
      0.35,
    );
    const clip = new AnimationClip("walk", 1, [
      ...tracks,
      ...feet.map(
        (foot) =>
          new QuaternionKeyframeTrack(
            `${foot.name}.quaternion`,
            [0, 1],
            [...tilt.toArray(), ...tilt.toArray()],
          ),
      ),
    ]);
    plantMovingShoes(clip, model);
    const mixer = new AnimationMixer(model);
    mixer.clipAction(clip).play();
    const normal = (foot: Bone) =>
      new Vector3(0, 1, 0).applyQuaternion(
        foot.getWorldQuaternion(new Quaternion()),
      );
    for (const [side, time] of [
      [0, 0.4],
      [1, 0.9],
    ]) {
      mixer.setTime(time!);
      expect(normal(feet[side!]!).y).toBeGreaterThan(0.999);
    }
    mixer.setTime(0.73);
    expect(normal(feet[0]!).y).toBeLessThan(0.99);
    const bank = Math.abs(
      new Vector3(1, 0, 0).applyQuaternion(
        feet[0]!.getWorldQuaternion(new Quaternion()),
      ).y,
    );
    expect(bank).toBeGreaterThan(0.04);
    expect(bank).toBeLessThan(0.16);
  });
});
