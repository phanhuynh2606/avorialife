import { expect, it } from "vitest";
import { AnimationMixer, LoopOnce, Quaternion, Vector3 } from "three/webgpu";
import { writeFile } from "node:fs/promises";
import { loadGaitGlb, MODELS } from "./gait-mesh";
import { alignGaitHead } from "../src/avatar/gait-posture";

it.each(["male_01", "male_02", "female_01", "female_02"])(
  "chạy nhìn trước như đi bộ theo bind pose riêng: %s",
  async (preset) => {
    const { scene } = await loadGaitGlb(new URL(`${preset}.glb`, MODELS));
    const { animations } = await loadGaitGlb(new URL("anims.glb", MODELS));
    for (const source of animations.filter(
      (a) => !["idle", "walk", "run", "run_to_walk"].includes(a.name),
    )) {
      const clip = source.clone();
      alignGaitHead(
        clip,
        scene,
        animations.find((a) => a.name === "walk"),
        animations.find((a) => a.name === "run"),
      );
      clip.tracks.forEach((track, i) => {
        expect(
          track.values,
          `${source.name}: không thay clip ngoài locomotion`,
        ).toEqual(source.tracks[i]!.values);
        expect(track.times).toEqual(source.tracks[i]!.times);
      });
    }
    const names = [
      "Hips",
      "Spine",
      "Spine1",
      "Spine2",
      "Neck",
      "Head",
      "LeftShoulder",
      "RightShoulder",
    ];
    const bones = names.map((name) =>
      scene.getObjectByName(`mixamorig${name}`)!,
    );
    const forward = bones.map((bone) =>
      new Vector3(0, 0, 1).applyQuaternion(
        bone.getWorldQuaternion(new Quaternion()).invert(),
      ),
    );
    const results = [];
    const prepared = new Map<string, (typeof animations)[number]>();
    for (const name of ["idle", "walk", "run", "run_to_walk"]) {
      const clip = animations.find((a) => a.name === name)!.clone();
      if (!process.env.HEAD_UNCORRECTED)
        alignGaitHead(
          clip,
          scene,
          animations.find((a) => a.name === "walk"),
          animations.find((a) => a.name === "run"),
        );
      prepared.set(name, clip);
      const source = animations.find((a) => a.name === name)!;
      for (const track of clip.tracks.filter(
        (t) => !/(?:Neck|Head)\.quaternion$/.test(t.name),
      )) {
        const original = source.tracks.find((t) => t.name === track.name)!;
        expect(
          track.values,
          `${track.name}: giữ thân/vai/tay/chân đã duyệt`,
        ).toEqual(original.values);
        expect(track.times).toEqual(original.times);
      }
      const mixer = new AnimationMixer(scene);
      const action = mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
      action.clampWhenFinished = true;
      const samples = Array.from({ length: 121 }, (_, frame) => {
        mixer.setTime((clip.duration * frame) / 120);
        scene.updateMatrixWorld(true);
        return bones.map((bone, i) => {
          const dir = forward[i]!.clone().applyQuaternion(
            bone.getWorldQuaternion(new Quaternion()),
          );
          return (Math.atan2(dir.y, Math.hypot(dir.x, dir.z)) * 180) / Math.PI;
        });
      });
      results.push({
        name,
        mean: bones.map(
          (_, i) =>
            samples.reduce((sum, row) => sum + row[i]!, 0) / samples.length,
        ),
        min: bones.map((_, i) => Math.min(...samples.map((row) => row[i]!))),
        max: bones.map((_, i) => Math.max(...samples.map((row) => row[i]!))),
        samples,
      });
      mixer.stopAllAction();
    }
    if (process.env.HEAD_REPORT)
      await writeFile(
        `${process.env.HEAD_REPORT}/${preset}-head.json`,
        JSON.stringify({ preset, names, results }, null, 2),
      );
    for (const row of results) {
      expect
        .soft(row.mean[5]!, `${preset}/${row.name}: hướng nhìn không cúi gằm`)
        .toBeGreaterThanOrEqual(-6);
      expect
        .soft(row.mean[5]!, `${preset}/${row.name}: không ngửa đầu quá cao`)
        .toBeLessThanOrEqual(10);
    }
    const walk = results.find((row) => row.name === "walk")!,
      run = results.find((row) => row.name === "run")!;
    expect(
      Math.abs(run.mean[5]! - walk.mean[5]!),
      "đầu chạy phải nhìn gần hướng của walk",
    ).toBeLessThanOrEqual(5);
    expect(
      run.max[5]! - run.min[5]!,
      "giữ dao động đầu tự nhiên",
    ).toBeGreaterThan(1);
    expect(run.max[5]! - run.min[5]!, "không gật đầu quá mạnh").toBeLessThan(
      12,
    );
    const head = bones[5]!;
    const sample = (name: string, time: number) => {
      const mixer = new AnimationMixer(scene);
      const action = mixer
        .clipAction(prepared.get(name)!)
        .setLoop(LoopOnce, 1)
        .play();
      action.clampWhenFinished = true;
      mixer.setTime(time);
      scene.updateMatrixWorld(true);
      const result = head.getWorldQuaternion(new Quaternion()).normalize();
      mixer.stopAllAction();
      return result;
    };
    const transition = prepared.get("run_to_walk")!;
    const entry = prepared.get("run")!.duration * 0.06;
    expect(
      sample("run", entry).angleTo(sample("run_to_walk", 0)),
      "đầu nối đúng pha chạy đầu transition",
    ).toBeLessThan(Math.PI / 180);
    expect(
      sample("run_to_walk", transition.duration).angleTo(sample("walk", 0)),
      "đầu nối đúng walk cuối transition",
    ).toBeLessThan(0.001);
    for (const [name, start, end] of [
      ["run", entry - 1 / 60, entry],
      ["run_to_walk", 0, 1 / 60],
      ["run_to_walk", transition.duration - 1 / 60, transition.duration],
    ] as const) {
      expect(
        sample(name, start).angleTo(sample(name, end)),
        "không giật đầu ở biên transition",
      ).toBeLessThan((3 * Math.PI) / 180);
    }
  },
);
