import { writeFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  AnimationClip,
  AnimationMixer,
  LoopOnce,
  SkinnedMesh,
  Vector3,
} from "three/webgpu";
import {
  relaxRunningHands,
  calibrateRunStride,
  groundClipShoes,
  plantMovingShoes,
} from "../src/avatar/PresetAvatar";
import { loadGaitGlb, MODELS, shoeVertices } from "./gait-mesh";
import { matchGaitPhase } from "../src/avatar/gait-phase";
import { soleHeight } from "../src/avatar/sole-height";
import { FOOTSTEP_PHASES, WORLD_CONFIG } from "@avoria/game-config";
import { alignGaitHead } from "../src/avatar/gait-posture";

describe("vệt chân đo bằng mesh giày đã skin", () => {
  it.each(["male_01", "male_02", "female_01", "female_02"])(
    "giày không chạm nhau và bước không bị kẹp trên ray: %s",
    async (preset) => {
      const { animations } = await loadGaitGlb(
        process.env.GAIT_LIBRARY
          ? new URL(process.env.GAIT_LIBRARY)
          : new URL("anims.glb", MODELS),
      );
      const { scene } = await loadGaitGlb(new URL(`${preset}.glb`, MODELS));
      const mesh = scene.getObjectByProperty(
        "isSkinnedMesh",
        true,
      ) as SkinnedMesh;
      const vertices = ["Left", "Right"].map((side) =>
        shoeVertices(mesh, side),
      );
      expect(vertices.every((indices) => indices.length > 20)).toBe(true);
      const heights = vertices.map((indices) =>
        soleHeight(mesh, indices.map((index) => ({ index }))),
      );
      const result = [];
      const prepared = new Map<string, AnimationClip>();
      for (const name of ["walk", "run", "run_to_walk"]) {
        const clip = animations.find((a) => a.name === name)!.clone();
        clip.tracks = clip.tracks.filter(
          (track) =>
            !/(?:Toe_End|ToeBase|Foot)\.(?:position|scale)$/.test(track.name) &&
            !/Hand(Thumb|Index|Middle|Ring|Pinky)/.test(track.name) &&
            !/ToeBase\.quaternion$/.test(track.name),
        );
        for (const track of clip.tracks)
          if (track.name.endsWith("Hips.position")) {
            for (let i = 2; i < track.values.length; i += 3)
              track.values[i] = track.values[2]!;
            if (process.env.GAIT_BASELINE || name !== "walk")
              for (let i = 0; i < track.values.length; i += 3)
                track.values[i] = track.values[0]!;
          }
        alignGaitHead(
          clip,
          scene,
          animations.find((a) => a.name === "walk"),
          animations.find((a) => a.name === "run"),
        );
        if (name === "run" || name === "run_to_walk") {
          relaxRunningHands(clip, scene);
        }
        if (process.env.GAIT_BASELINE && name === "run_to_walk")
          groundClipShoes(clip, scene);
        else plantMovingShoes(clip, scene);
        if (name === "run" && !process.env.GAIT_BASELINE)
          calibrateRunStride(clip, scene);
        prepared.set(name, clip);
        const mixer = new AnimationMixer(scene);
        const action = mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
        action.clampWhenFinished = true;
        const ankles = ["Left", "Right"].map((side) =>
          scene.getObjectByName(`mixamorig${side}Foot`)!,
        );
        const knees = ["Left", "Right"].map((side) =>
          scene.getObjectByName(`mixamorig${side}Leg`)!,
        );
        const ankleX: number[][] = [[], []];
        const laneX: number[][] = [[], []];
        const hips = scene.getObjectByName("mixamorigHips")!;
        let gap = Infinity,
          kneeGap = Infinity,
          overlapSamples = 0;
        const shinOut = [Infinity, Infinity];
        const footOut = [Infinity, Infinity];
        const footOutMax = [-Infinity, -Infinity];
        const centers: Vector3[][] = [[], []];
        for (let frame = 0; frame <= 240; frame++) {
          mixer.setTime((clip.duration * frame) / 240);
          scene.updateMatrixWorld(true);
          mesh.skeleton.update();
          const shoes = vertices.map((indices) =>
            indices.map((i) =>
              mesh
                .getVertexPosition(i, new Vector3())
                .applyMatrix4(mesh.matrixWorld),
            ),
          );
          shoes.forEach((points, side) => {
            expect(heights[side]!()).toBeCloseTo(Math.min(...points.map((p) => p.y)), 6);
          });
          const bounds = shoes.map((points) => ({
            minX: Math.min(...points.map((p) => p.x)),
            maxX: Math.max(...points.map((p) => p.x)),
            minZ: Math.min(...points.map((p) => p.z)),
            maxZ: Math.max(...points.map((p) => p.z)),
          }));
          if (
            bounds[0]!.minZ <= bounds[1]!.maxZ &&
            bounds[1]!.minZ <= bounds[0]!.maxZ
          ) {
            gap = Math.min(gap, bounds[0]!.minX - bounds[1]!.maxX);
            overlapSamples++;
          }
          kneeGap = Math.min(
            kneeGap,
            knees[0]!.getWorldPosition(new Vector3()).x -
              knees[1]!.getWorldPosition(new Vector3()).x,
          );
          const hipX = hips.getWorldPosition(new Vector3()).x;
          ankles.forEach((ankle, side) => {
            const x = ankle.getWorldPosition(new Vector3()).x;
            ankleX[side]!.push(x);
            laneX[side]!.push(x - hipX);
            if (name === "run") {
              const sign = side === 0 ? 1 : -1;
              const a = ankle.getWorldPosition(new Vector3());
              const k = knees[side]!.getWorldPosition(new Vector3());
              const toe = scene
                .getObjectByName(
                  `mixamorig${side === 0 ? "Left" : "Right"}ToeBase`,
                )!
                .getWorldPosition(new Vector3());
              shinOut[side] = Math.min(
                shinOut[side]!,
                Math.asin(a.clone().sub(k).normalize().x * sign),
              );
              footOut[side] = Math.min(
                footOut[side]!,
                Math.asin(toe.sub(a).normalize().x * sign),
              );
              footOutMax[side] = Math.max(
                footOutMax[side]!,
                Math.asin(toe.normalize().x * sign),
              );
            }
          });
          shoes.forEach((points, side) =>
            centers[side]!.push(
              points
                .reduce((sum, p) => sum.add(p), new Vector3())
                .multiplyScalar(1 / points.length),
            ),
          );
        }
        const excursion = ankleX.map((x) => Math.max(...x) - Math.min(...x));
        const laneExcursion = laneX.map((x) => Math.max(...x) - Math.min(...x));
        const slip = centers.map((points, side) => {
          const contact =
            name !== "run"
              ? FOOTSTEP_PHASES.walk[side]!
              : FOOTSTEP_PHASES.run[side]!;
          const start =
            Math.round((contact + (name !== "run" ? 0.08 : 0.05)) * 240) % 240;
          const endPhase = contact + (name !== "run" ? 0.3 : 0.11);
          const end = Math.round(
            (name === "run_to_walk" ? Math.min(0.99, endPhase) : endPhase % 1) *
              240,
          );
          const dt = (((end - start + 240) % 240) * clip.duration) / 240;
          const displacement = points[end]!.clone().sub(points[start]!);
          displacement.z += (name !== "run" ? WORLD_CONFIG.walkSpeed : WORLD_CONFIG.runSpeed) * dt;
          return Math.hypot(displacement.x, displacement.z);
        });
        result.push({
          preset,
          name,
          gap,
          kneeGap,
          excursion,
          laneExcursion,
          slip,
          overlapSamples,
          duration: clip.duration,
          ...(name === "run" ? { shinOut, footOut, footOutMax } : {}),
        });
        if (process.env.GAIT_REPORT)
          await writeFile(
            `${process.env.GAIT_REPORT}/${preset}.json`,
            JSON.stringify(result, null, 2),
          );
        if (!process.env.GAIT_MEASURE_ONLY) {
          expect(overlapSamples).toBeGreaterThan(8);
          expect
            .soft(gap, `${preset}/${name}: mép trong giày`)
            .toBeGreaterThan(0.005);
          expect
            .soft(kneeGap, `${preset}/${name}: đầu gối`)
            .toBeGreaterThan(0.055);
          if (name === "run")
            for (const distance of slip)
              expect
                .soft(distance, "trượt chân trụ khi chạy")
                .toBeLessThan(0.015);
          if (name === "run") {
            for (const angle of shinOut)
              expect
                .soft(angle, "cẳng chân không chụm vào trong")
                .toBeGreaterThan(0);
            for (const angle of footOut)
              expect
                .soft(angle, "bàn chân không chụm vào trong")
                .toBeGreaterThan(0);
            for (let side = 0; side < 2; side++)
              expect
                .soft(
                  footOutMax[side]! - footOut[side]!,
                  "bàn chân vung phải dao động góc tự nhiên",
                )
                .toBeGreaterThan(0.015);
            expect(
              clip.duration,
              "không kéo jog thành dáng quay chậm",
            ).toBeLessThan(0.84);
          }
          if (name === "walk")
            for (const distance of slip)
              expect.soft(distance, "trượt chân trụ khi đi").toBeLessThan(0.04);
          if (name === "walk")
            for (const distance of excursion) {
              expect
                .soft(
                  distance,
                  "cổ chân phải có đường cong, không cố định trên ray",
                )
                .toBeGreaterThan(0.012);
              expect(distance).toBeLessThan(0.09);
            }
          if (name === "walk")
            for (const distance of laneExcursion)
              expect
                .soft(
                  distance,
                  "đường cong cổ chân tương đối với hông cũng phải còn",
                )
                .toBeGreaterThan(0.004);
        }
        mixer.stopAllAction();
      }
      if (!process.env.GAIT_BASELINE) {
        const idle = animations.find((a) => a.name === "idle")!.clone();
        const idleFeet = (
          await loadGaitGlb(new URL("idle-feet.glb", MODELS))
        ).animations.find((a) => a.name === preset)!;
        idle.tracks = idle.tracks.filter(
          (t) =>
            !/(?:Toe_End|ToeBase|Foot)\.(?:position|scale)$/.test(t.name) &&
            !/ToeBase\.quaternion$|Hand(Thumb|Index|Middle|Ring|Pinky)/.test(
              t.name,
            ),
        );
        for (const ankle of idleFeet.tracks) {
          const index = idle.tracks.findIndex((t) => t.name === ankle.name);
          if (index >= 0) idle.tracks[index] = ankle.clone();
        }
        for (const track of idle.tracks)
          if (track.name.endsWith("Hips.position")) {
            for (let i = 0; i < track.values.length; i += 3) {
              track.values[i] = track.values[0]!;
              track.values[i + 2] = track.values[2]!;
            }
          }
        alignGaitHead(
          idle,
          scene,
          animations.find((a) => a.name === "walk"),
          animations.find((a) => a.name === "run"),
        );
        groundClipShoes(idle, scene);
        prepared.set("idle", idle);
        const naturalStep = new Map<string, number>();
        for (const [name, clip] of prepared) {
          const mixer = new AnimationMixer(scene);
          const action = mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
          action.clampWhenFinished = true;
          let previous: Vector3[] | undefined;
          let maximum = 0;
          for (let frame = 0; frame < clip.duration * 60; frame++) {
            mixer.setTime(frame / 60);
            scene.updateMatrixWorld(true);
            const feet = ["Left", "Right"].map((side) =>
              scene
                .getObjectByName(`mixamorig${side}Foot`)!
                .getWorldPosition(new Vector3()),
            );
            if (previous)
              feet.forEach(
                (p, side) =>
                  (maximum = Math.max(maximum, p.distanceTo(previous![side]!))),
              );
            previous = feet;
          }
          naturalStep.set(name, maximum);
          mixer.stopAllAction();
        }
        for (const [from, to] of [
          ["idle", "walk"],
          ["walk", "run"],
          ["run", "run_to_walk"],
          ["run_to_walk", "walk"],
          ["walk", "idle"],
        ]) {
          for (const phase of [0, 0.25, 0.5, 0.75]) {
            const mixer = new AnimationMixer(scene);
            const source = mixer.clipAction(prepared.get(from!)!).play();
            if (from === "run_to_walk") {
              source.setLoop(LoopOnce, 1);
              source.clampWhenFinished = true;
            }
            source.time = source.getClip().duration * phase;
            mixer.update(0);
            const entry = ["Left", "Right"].map((side) =>
              scene
                .getObjectByName(`mixamorig${side}Foot`)!
                .getWorldPosition(new Vector3()),
            );
            const target = mixer.clipAction(prepared.get(to!)!).play();
            if (to === "run_to_walk") {
              target.setLoop(LoopOnce, 1);
              target.clampWhenFinished = true;
            }
            target.time =
              target.getClip().duration *
              matchGaitPhase(scene, target.getClip(), from!);
            let previous: Vector3[] | undefined;
            for (let frame = 0; frame <= 12; frame++) {
              source.setEffectiveWeight(1 - frame / 12);
              target.setEffectiveWeight(frame / 12);
              mixer.update(frame ? 1 / 60 : 0);
              scene.updateMatrixWorld(true);
              const current = ["Left", "Right"].map((side) =>
                scene
                  .getObjectByName(`mixamorig${side}Foot`)!
                  .getWorldPosition(new Vector3()),
              );
              if (!frame)
                current.forEach((p, side) =>
                  expect
                    .soft(
                      p.distanceTo(entry[side]!),
                      "không nhảy tư thế khi bắt đầu blend",
                    )
                    .toBeLessThan(0.0001),
                );
              const limit =
                Math.max(naturalStep.get(from!)!, naturalStep.get(to!)!) * 1.5 +
                0.005;
              if (previous)
                current.forEach((p, side) =>
                  expect
                    .soft(
                      p.distanceTo(previous![side]!),
                      `${preset}/${from}->${to}: không vượt vận tốc vung chân tự nhiên`,
                    )
                    .toBeLessThan(limit),
                );
              previous = current;
            }
            mixer.stopAllAction();
          }
        }
      }
    },
    // Đo 3 clip × 241 khung bằng đỉnh giày đã skin nên mất 5–7 s mỗi preset, vượt mức 5 s mặc định.
    30_000,
  );
});
