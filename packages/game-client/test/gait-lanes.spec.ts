import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  AnimationMixer,
  Group,
  LoopOnce,
  Object3D,
  Vector3,
} from "three/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

interface RigNode {
  name?: string;
  translation?: [number, number, number];
  rotation?: [number, number, number, number];
  scale?: [number, number, number];
  children?: number[];
}

const MODELS = new URL(
  "../../../apps/web/public/models/characters/",
  import.meta.url,
);

describe("vệt chân trong kho animation xuất từ Blender", () => {
  it.each(["male_01", "male_02", "female_01", "female_02"])(
    "không cắt chân trên %s",
    async (preset) => {
      const library = await readFile(new URL("anims.glb", MODELS));
      const { animations } = await new GLTFLoader().parseAsync(
        library.buffer.slice(
          library.byteOffset,
          library.byteOffset + library.byteLength,
        ),
        "",
      );
      // Chỉ cần skeleton để kiểm tra quỹ đạo; không tải texture hoặc giải nén mesh Draco.
      const body = await readFile(new URL(`${preset}.glb`, MODELS));
      const { nodes } = JSON.parse(
        body.subarray(20, 20 + body.readUInt32LE(12)).toString(),
      ) as { nodes: RigNode[] };
      const bones = nodes.map((node) => {
        const bone = new Object3D();
        bone.name = (node.name ?? "").replaceAll(":", "");
        if (node.translation) bone.position.fromArray(node.translation);
        if (node.rotation) bone.quaternion.fromArray(node.rotation);
        if (node.scale) bone.scale.fromArray(node.scale);
        return bone;
      });
      nodes.forEach((node, i) =>
        node.children?.forEach((child) => bones[i]!.add(bones[child]!)),
      );
      const root = new Group();
      for (const bone of bones) if (!bone.parent) root.add(bone);
      const left = root.getObjectByName("mixamorigLeftFoot")!;
      const right = root.getObjectByName("mixamorigRightFoot")!;
      const hips = root.getObjectByName("mixamorigHips")!;
      for (const name of ["walk", "run", "run_to_walk"]) {
        const clip = animations.find((item) => item.name === name)!.clone();
        clip.tracks = clip.tracks.filter(
          (track) =>
            !/(?:Toe_End|ToeBase|Foot)\.(?:position|scale)$/.test(track.name),
        );
        const mixer = new AnimationMixer(root);
        mixer.clipAction(clip).play();
        for (let frame = 0; frame < 240; frame++) {
          mixer.setTime((clip.duration * frame) / 240);
          root.updateMatrixWorld(true);
          const l = left.getWorldPosition(new Vector3());
          const r = right.getWorldPosition(new Vector3());
          const center = hips.getWorldPosition(new Vector3());
          expect(l.x - r.x, `${preset}/${name}/${frame}`).toBeGreaterThan(
            name === "walk" ? 0.22 : 0.12,
          );
          expect(l.x - center.x).toBeGreaterThan(0.06);
          expect(center.x - r.x).toBeGreaterThan(0.06);
          expect(l.x - center.x).toBeLessThan(0.12);
          expect(center.x - r.x).toBeLessThan(0.12);
        }
        mixer.stopAllAction();
      }
    },
  );
});
