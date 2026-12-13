import { AnimationClip, AnimationMixer, Bone, Group, NumberKeyframeTrack, Vector3 } from "three";
import { expect, test } from "vitest";
import {
  createNpcPoseClips,
  bindNpcActions,
  findNpcWalkClip,
  NPC_ACTION,
  SIT_DOWN_SECONDS,
  STAND_UP_SECONDS,
} from "../src/npc-animation";
import { BENCH_CLIP, BENCH_FRONT } from "../src/avatar/constants";

test("rebinding NPC actions after scene cleanup animates the same model again", () => {
  const model = new Group();
  const clip = new AnimationClip(NPC_ACTION.IDLE, 1, [
    new NumberKeyframeTrack(".position[x]", [0, 1], [0, 1]),
  ]);
  const mixer = new AnimationMixer(model);
  const first = bindNpcActions(mixer, [clip], undefined).get(NPC_ACTION.IDLE)!;
  first.play();
  mixer.update(0.25);
  expect(model.position.x).toBeCloseTo(0.25);

  mixer.stopAllAction();
  mixer.uncacheRoot(model);
  expect(mixer.existingAction(clip)).toBeNull();
  const next = bindNpcActions(mixer, [clip], undefined).get(NPC_ACTION.IDLE)!;
  expect(next).not.toBe(first);
  next.play();
  mixer.update(0.5);
  expect(model.position.x).toBeCloseTo(0.5);
});

test("accepts both canonical and exported Walking clip names", () => {
  const walking = new AnimationClip("Walking", 1, []);
  const walk = new AnimationClip("walk", 1, []);
  expect(findNpcWalkClip([walking])).toBe(walking);
  expect(findNpcWalkClip([walking, walk])).toBe(walk);
  expect(findNpcWalkClip([new AnimationClip("Waving", 1, [])])).toBeUndefined();
});

// Bộ xương giả theo tên Mixamo: đùi/cẳng chân 0,4 m, mũi chân nhô 0,1 m về trước
function poseRig() {
  const model = new Group();
  const joint = (
    name: string,
    parent: Group | Bone,
    x: number,
    y: number,
    z = 0,
  ) => {
    const bone = new Bone();
    bone.name = `mixamorig:${name}`;
    bone.position.set(x, y, z);
    parent.add(bone);
    return bone;
  };
  const hips = joint("Hips", model, 0, 0.85);
  const spine = joint("Spine", hips, 0, 0.2);
  const head = joint("Head", spine, 0, 0.3);
  const legs: Bone[] = [];
  const feet: Bone[] = [];
  const wrists: Bone[] = [];
  for (const [side, x] of [
    ["Left", 1],
    ["Right", -1],
  ] as const) {
    const arm = joint(`${side}Arm`, spine, 0.15 * x, 0.2);
    const elbow = joint(`${side}ForeArm`, arm, 0.25 * x, 0);
    wrists.push(joint(`${side}Hand`, elbow, 0.24 * x, 0));
    const thigh = joint(`${side}UpLeg`, hips, 0.1 * x, 0);
    const shin = joint(`${side}Leg`, thigh, 0, -0.4);
    legs.push(shin);
    const foot = joint(`${side}Foot`, shin, 0, -0.4);
    feet.push(joint(`${side}ToeBase`, foot, 0, 0, 0.1));
  }
  return { model, hips, head, legs, feet, wrists };
}

test("NPC pose clips lower both arms and keep feet grounded when seated", () => {
  const { model, hips, head, legs, feet, wrists } = poseRig();
  const hipsHeight = hips.position.y;
  const clips = createNpcPoseClips(model);
  expect(hips.position.y).toBe(hipsHeight);
  const mixer = new AnimationMixer(model);
  const play = (name: string, t: number) => {
    mixer.stopAllAction();
    mixer.clipAction(clips.find((clip) => clip.name === name)!).play();
    mixer.update(t);
    model.updateMatrixWorld(true);
  };

  play(NPC_ACTION.IDLE, 0.2);
  for (const wrist of wrists)
    expect(wrist.matrixWorld.elements[13]).toBeLessThan(1);

  play(NPC_ACTION.GREET, 0.55);
  expect(wrists[1]!.matrixWorld.elements[13]).toBeGreaterThan(1.25);

  const forward = () => new Vector3(0, 0, 1).applyQuaternion(head.quaternion);
  play(NPC_ACTION.NOD, 0.26);
  expect(forward().y).toBeLessThan(-0.1);

  play(NPC_ACTION.LOOK_AROUND, 0.38);
  expect(forward().x).toBeGreaterThan(0.2);
  play(NPC_ACTION.LOOK_AROUND, 1.08);
  expect(forward().x).toBeLessThan(-0.2);

  play(NPC_ACTION.SIT, 0.2);
  expect(hips.position.y).toBeLessThan(0.6);
  for (const knee of legs)
    expect(knee.matrixWorld.elements[14]).toBeGreaterThan(0.3);
  for (const foot of feet)
    expect(foot.matrixWorld.elements[13]).toBeCloseTo(0.05);
});

test("sit-down backs the hips onto the bench with both feet planted; stand-up reverses it", () => {
  const { model, hips, feet } = poseRig();
  // Bảng động tác NPC lấy clip theo tên (NPC_ACTION.STAND_UP) nên clip ghế chỉ dựng khi có yêu cầu
  expect(createNpcPoseClips(model).map((clip) => clip.name)).not.toContain(BENCH_CLIP.UP);
  const clips = createNpcPoseClips(model, true);
  const named = (name: string) => clips.find((clip) => clip.name === name)!;
  const down = named(BENCH_CLIP.DOWN);
  const rest = named(BENCH_CLIP.REST);
  const up = named(BENCH_CLIP.UP);
  expect(down).toBeDefined();
  expect(up).toBeDefined();
  expect(down.duration).toBe(SIT_DOWN_SECONDS);
  expect(up.duration).toBe(STAND_UP_SECONDS);

  const mixer = new AnimationMixer(model);
  // Diễn 1 clip tới thời điểm t rồi đọc hông và bàn chân
  const pose = (clip: AnimationClip, t: number) => {
    mixer.stopAllAction();
    mixer.clipAction(clip).play();
    mixer.update(t);
    model.updateMatrixWorld(true);
    return {
      hip: hips.getWorldPosition(new Vector3()),
      feet: feet.map((foot) => foot.getWorldPosition(new Vector3())),
    };
  };
  // Giá trị tại mốc đầu/cuối của từng track (clip lặp nên không lấy mẫu đúng thời điểm cuối qua mixer được)
  const edge = (clip: AnimationClip, last: boolean): ArrayLike<number>[] =>
    clip.tracks.map((track) => {
      const size = track.getValueSize();
      return Array.from(last ? track.values.slice(-size) : track.values.slice(0, size));
    });
  // so sánh hai bộ giá trị mốc theo từng track
  const sameEdge = (a: ArrayLike<number>[], b: ArrayLike<number>[]) =>
    a.forEach((values, i) =>
      Array.from(values).forEach((v, k) =>
        expect(v).toBeCloseTo(b[i]![k]!, 6),
      ),
    );
  const near = (a: Vector3, b: Vector3, tolerance = 1e-4) =>
    expect(a.distanceTo(b)).toBeLessThan(tolerance);
  const idleClip = named(NPC_ACTION.IDLE);
  const sitClip = named(NPC_ACTION.SIT);
  const idle = pose(idleClip, 0.2);
  const sit = pose(sitClip, 0.2);

  // Suốt lúc khuỤu xuống: bàn chân ghim đúng chỗ lúc đứng (chỉ chệch vài cm giữa hai mốc; hai chân
  // hơi xẹ ra nên chỉ đo độ cao và cự ly trước-sau), hông chỉ hạ xuống và lùi ra sau
  const times = down.tracks[0]!.times;
  const flat = (at: Vector3) => new Vector3(0, at.y, at.z);
  let last = idle.hip;
  for (let k = 0; k < times.length - 1; k++) {
    for (const t of [times[k]!, (times[k]! + times[k + 1]!) / 2]) {
      const { hip, feet: at } = pose(down, t);
      for (let f = 0; f < at.length; f++)
        near(flat(at[f]!), flat(idle.feet[f]!), t === times[k] ? 1e-4 : 0.05);
      expect(hip.y).toBeLessThanOrEqual(last.y + 1e-6);
      expect(hip.z).toBeLessThanOrEqual(last.z + 1e-6);
      last = hip;
    }
  }
  // tư thế cuối khi ngồi hẳn: lùi hông về sau đúng chỗ đứng trước ghế so với clip "sit"
  near(
    pose(down, down.duration - 1e-3).hip,
    sit.hip.clone().add(new Vector3(0, 0, -BENCH_FRONT)),
    1e-2,
  );

  // Mốc đầu của clip ngồi = đứng nghỉ, mốc cuối = tư thế "sit"; đứng dậy diễn ngược y hệt hai mốc đó
  const idleEdge = edge(idleClip, false);
  sameEdge(edge(down, false).slice(0, idleEdge.length), idleEdge);
  const [sitHips, ...sitBones] = edge(sitClip, false);
  const [downHips, ...downBones] = edge(down, true);
  sameEdge(downBones.slice(0, sitBones.length), sitBones);
  expect(downHips[0]).toBeCloseTo(sitHips[0]!, 6);
  expect(downHips[1]).toBeCloseTo(sitHips[1]!, 6);
  expect(downHips[2]).toBeCloseTo(sitHips[2]! - BENCH_FRONT, 5);
  sameEdge(edge(up, false), edge(down, true));
  sameEdge(edge(rest, false), edge(down, true));
  sameEdge(edge(rest, true), edge(up, false));
  const breath = rest.tracks.at(-1)!;
  expect(Array.from(breath.values.slice(8, 12))).not.toEqual(Array.from(breath.values.slice(0, 4)));
  sameEdge(edge(up, true), edge(down, false));
  // xương sống (track cuối) ngả tới lúc khuỵu rồi thẳng lại ở hai đầu
  const spine = down.tracks.at(-1)!;
  expect(Array.from(spine.values.slice(0, 4))).toEqual([0, 0, 0, 1]);
  expect(Array.from(spine.values.slice(-4))).toEqual([0, 0, 0, 1]);
  expect(spine.values[8]).toBeGreaterThan(0.15);
});
