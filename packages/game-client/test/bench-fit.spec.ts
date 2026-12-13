import { AnimationMixer, LoopOnce, SkinnedMesh, Vector3 } from "three/webgpu";
import { expect, it } from "vitest";
import { BENCH_CLIP, BENCH_FRONT } from "../src/avatar/constants";
import { createNpcPoseClips } from "../src/npc-animation";
import { loadGaitGlb, MODELS } from "./gait-mesh";

it.each([
  "male_01",
  "female_01",
  "../outfits/male_01_aodai",
  "../outfits/female_01_aodai",
])("keeps %s above the driving lobby bench", async (preset) => {
  const { scene } = await loadGaitGlb(new URL(`${preset}.glb`, MODELS));
  const mesh = scene.getObjectByProperty("isSkinnedMesh", true);
  if (!(mesh instanceof SkinnedMesh)) throw new Error("Missing character mesh");
  const mixer = new AnimationMixer(scene);
  const clips = createNpcPoseClips(scene, true, 0.461);
  const point = new Vector3();
  for (const name of Object.values(BENCH_CLIP)) {
    const clip = clips.find((c) => c.name === name)!;
    const action = mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
    action.clampWhenFinished = true;
    for (let i = 0; i <= 10; i++) {
      mixer.setTime((i * clip.duration) / 10);
      scene.updateMatrixWorld(true);
      let bottom = Infinity,
        floor = Infinity;
      const count = mesh.geometry.getAttribute("position").count;
      for (let j = 0; j < count; j++) {
        mesh.getVertexPosition(j, point).applyMatrix4(mesh.matrixWorld);
        floor = Math.min(floor, point.y);
        if (point.z + BENCH_FRONT <= 0.266) bottom = Math.min(bottom, point.y);
      }
      if (!preset.startsWith("../outfits/"))
        expect.soft(Math.abs(floor)).toBeLessThan(0.025);
      expect.soft(bottom).toBeGreaterThanOrEqual(0.46);
      if (name === BENCH_CLIP.REST || i === (name === BENCH_CLIP.DOWN ? 10 : 0))
        expect.soft(bottom).toBeCloseTo(0.461, 2);
    }
    mixer.stopAllAction();
  }
});
