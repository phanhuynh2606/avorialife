import { AnimationMixer, Box3, SkinnedMesh, Vector3 } from "three/webgpu";
import { expect, it } from "vitest";
import { FARM_ANIMAL_MODELS, PET_MODELS } from "@avoria/assets-manifest";
import { getPetGait, SHIBA_PET_SPECIES } from "@avoria/game-config";
import { petStrideClip } from "../src/pet-stride";
import { loadGaitGlb, MODELS } from "./gait-mesh";

const SAMPLES = 120;
const median = (values: number[]) =>
  values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

// So sánh cùng một đỉnh da ở hai thời điểm để tránh nhầm chuyển động
// của khớp ngón với chuyển động của phần bàn chân đang tì xuống đất.
it.each([
  [SHIBA_PET_SPECIES, "dog_walk", "walk"],
  [SHIBA_PET_SPECIES, "dog_run", "run"],
  ["tabby_cat", "cat_walk", "walk"],
  ["tabby_cat", "cat_run", "run"],
  ["white_rabbit", "rabbit_ANIM_Rabbit_Gallop", "run"],
] as const)(
  "%s · %s khớp tốc độ bàn chân trên GLB",
  async (species, name, gait) => {
    const dog = species === SHIBA_PET_SPECIES;
    const asset = dog ? FARM_ANIMAL_MODELS.DOG : PET_MODELS[species];
    const { scene, animations } = await loadGaitGlb(
      new URL("../../" + asset.slice(1), MODELS),
    );
    // Bỏ chuẩn chiều cao avatar của loader test. FarmAnimal đưa Shiba về 51 cm.
    scene.scale.setScalar(1);
    scene.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(scene, true);
    const scale = dog ? 0.51 / (bounds.max.y - bounds.min.y) : 1;
    const mesh = scene.getObjectByProperty("isSkinnedMesh", true);
    if (!(mesh instanceof SkinnedMesh)) throw new Error(asset);
    const toes = mesh.skeleton.bones.filter((bone) =>
      bone.name.includes("Toe"),
    );
    expect(toes).toHaveLength(4);
    const original = animations.find((c) => c.name === name)!;
    const clip = petStrideClip(original);
    expect(clip.duration).toBe(original.duration);
    if (gait === "run") expect(clip).not.toBe(original);
    const mixer = new AnimationMixer(scene);
    mixer.clipAction(clip).play();
    const count = mesh.geometry.getAttribute("position").count;
    const previous = new Float64Array(count);
    const point = new Vector3();
    const series = toes.map(() =>
      Array<{ height: number; speed: number; supporting: boolean }>(),
    );
    for (let frame = 0; frame < SAMPLES; frame++) {
      mixer.setTime((frame * clip.duration) / SAMPLES);
      scene.updateMatrixWorld(true);
      const feet = toes.map((toe) => ({
        center: toe.getWorldPosition(new Vector3()).multiplyScalar(scale),
        low: Infinity,
        vertices: Array<{ y: number; speed: number }>(),
      }));
      for (let i = 0; i < count; i++) {
        mesh
          .getVertexPosition(i, point)
          .applyMatrix4(mesh.matrixWorld)
          .multiplyScalar(scale);
        const speed = ((previous[i]! - point.z) * SAMPLES) / clip.duration;
        previous[i] = point.z;
        for (const foot of feet) {
          const { center } = foot;
          if (
            Math.abs(point.z - center.z) > 0.065 ||
            Math.abs(point.x - center.x) > 0.045 ||
            point.y > center.y + 0.025
          )
            continue;
          foot.low = Math.min(foot.low, point.y);
          foot.vertices.push({ y: point.y, speed });
        }
      }
      const bottom = Math.min(...feet.map((foot) => foot.low));
      feet.forEach(({ low, vertices }, j) => {
        if (!frame) return;
        const sole = vertices.filter((v) => v.y < low + 0.006);
        series[j]!.push({
          height: low,
          speed: sole.length ? median(sole.map((v) => v.speed)) : 0,
          supporting: low <= bottom + 0.006,
        });
      });
    }
    const stance = series.flatMap((samples) => {
      const floor = Math.min(...samples.map((s) => s.height));
      return samples
        .filter((s) => s.height < floor + 0.01 && s.speed > 0)
        .map((s) => s.speed);
    });
    expect(stance.length).toBeGreaterThan(0);
    const { timeScale } = getPetGait(species, 1, 1, gait, 1, gait === "run");
    expect(1 / timeScale).toBeCloseTo(median(stance), 2);

    // Độ lệch dọc trong từng pha tì chân liên tục. Không cho bước trượt
    // về trước bù trừ cho bước trượt về sau ở một chân khác.
    const drift: number[] = [];
    for (const samples of series) {
      const floor = Math.min(...samples.map((s) => s.height));
      let distance = 0;
      let length = 0;
      for (let i = 0; i <= samples.length; i++) {
        const sample = samples[i];
        if (
          sample?.supporting &&
          sample.height < floor + 0.01 &&
          sample.speed > 0
        ) {
          distance +=
            ((1 / timeScale - sample.speed) * clip.duration) / SAMPLES;
          length++;
        } else {
          if (length >= 4) drift.push(Math.abs(distance));
          distance = length = 0;
        }
      }
    }
    expect(drift.length).toBeGreaterThan(0);
    expect(Math.max(...drift)).toBeLessThan(0.015);
  },
  15000,
);
