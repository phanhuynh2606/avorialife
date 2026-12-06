import { AnimationClip, AnimationMixer, Bone, Group, NumberKeyframeTrack, Vector3 } from "three";
import { expect, test } from "vitest";
import {
  createNpcPoseClips,
  bindNpcActions,
  findNpcWalkClip,
  NPC_ACTION,
} from "../src/npc-animation";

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

test("NPC pose clips lower both arms and keep feet grounded when seated", () => {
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
