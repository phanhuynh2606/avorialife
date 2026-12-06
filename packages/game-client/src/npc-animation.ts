import {
  AnimationClip,
  type AnimationMixer,
  Bone,
  LoopOnce,
  Object3D,
  Quaternion,
  QuaternionKeyframeTrack,
  Vector3,
  VectorKeyframeTrack,
} from "three/webgpu";

export const NPC_ACTION = {
  IDLE: "idle",
  WALK: "walk",
  GREET: "greet",
  NOD: "nod",
  LOOK_AROUND: "look_around",
  SIT: "sit",
  STAND_UP: "stand_up",
} as const;

export type NpcAction = (typeof NPC_ACTION)[keyof typeof NPC_ACTION];

const SIDES = [
  ["Left", 1],
  ["Right", -1],
] as const;
const GROUND_UP = new Vector3(0, 1, 0);
const SIDE_AXIS = new Vector3(1, 0, 0);

const NPC_ONE_SHOT_ACTIONS = [
  NPC_ACTION.GREET,
  NPC_ACTION.NOD,
  NPC_ACTION.LOOK_AROUND,
] as const;

export function bindNpcActions(mixer: AnimationMixer, clips: readonly AnimationClip[], walk: AnimationClip | undefined) {
  const actions = new Map(clips.map((clip) => [clip.name, mixer.clipAction(clip)]));
  if (walk) actions.set(NPC_ACTION.WALK, mixer.clipAction(walk));
  for (const name of NPC_ONE_SHOT_ACTIONS) {
    const gesture = actions.get(name);
    if (!gesture) continue;
    gesture.setLoop(LoopOnce, 1);
    gesture.clampWhenFinished = true;
  }
  return actions;
}

export function findNpcWalkClip(clips: readonly AnimationClip[]) {
  return (
    clips.find((clip) => clip.name === NPC_ACTION.WALK) ??
    clips.find((clip) => /^walk(?:ing)?$/i.test(clip.name.trim()))
  );
}

export function createNpcPoseClips(model: Object3D): AnimationClip[] {
  const bones = new Map<string, Bone>();
  model.traverse((object) => {
    if (object instanceof Bone)
      bones.set(object.name.replace(/^mixamorig:?/, ""), object);
  });
  const hips = bones.get("Hips");
  if (!hips) return [];
  const head = bones.get("Head");

  const rest = Array.from(
    bones.values(),
    (bone) => [bone, bone.quaternion.clone()] as const,
  );
  const restHip = hips.position.clone();
  const posed = rest.filter(
    ([bone]) => bone === head || /(?:Arm|UpLeg|Leg|Foot)$/.test(bone.name),
  );
  const aim = (name: string, childName: string, direction: Vector3) => {
    const bone = bones.get(name);
    const child = bones.get(childName);
    if (!bone?.parent || !child) return;
    const from = child
      .getWorldPosition(new Vector3())
      .sub(bone.getWorldPosition(new Vector3()))
      .normalize();
    if (!from.lengthSq()) return;
    const parentRotation = bone.parent.getWorldQuaternion(new Quaternion());
    const delta = new Quaternion().setFromUnitVectors(
      from,
      direction.normalize(),
    );
    bone.quaternion.premultiply(
      parentRotation.clone().invert().multiply(delta).multiply(parentRotation),
    );
  };
  const capture = () => ({
    hip: hips.position.clone(),
    rotations: posed.map(([bone]) => bone.quaternion.clone()),
  });
  const clip = (
    name: string,
    times: number[],
    poses: ReturnType<typeof capture>[],
  ) =>
    new AnimationClip(name, times.at(-1), [
      new VectorKeyframeTrack(
        `${hips.uuid}.position`,
        times,
        poses.flatMap(({ hip }) => hip.toArray()),
      ),
      ...posed.map(
        ([bone], i) =>
          new QuaternionKeyframeTrack(
            `${bone.uuid}.quaternion`,
            times,
            poses.flatMap(({ rotations }) => rotations[i]!.toArray()),
          ),
      ),
    ]);

  for (const [side, x] of SIDES) {
    aim(`${side}Arm`, `${side}ForeArm`, new Vector3(x * 0.29, -1, 0.06));
    aim(`${side}ForeArm`, `${side}Hand`, new Vector3(x * 0.13, -1, 0.15));
  }
  const idle = capture();
  aim("RightArm", "RightForeArm", new Vector3(-0.92, 0.17, 0.32));
  const wave = (x: number) => {
    aim("RightForeArm", "RightHand", new Vector3(x, 0.96, 0.15));
    return capture();
  };
  const waveOut = wave(-0.52);
  const waveIn = wave(0.35);
  posed.forEach(([bone], i) => bone.quaternion.copy(idle.rotations[i]!));

  const gestures: AnimationClip[] = [];
  if (head?.parent) {
    const neutral = head.quaternion.clone();
    const parentInverse = head.parent
      .getWorldQuaternion(new Quaternion())
      .invert();
    const turnHead = (axis: Vector3, radians: number) => {
      const localAxis = axis.clone().applyQuaternion(parentInverse);
      head.quaternion
        .copy(neutral)
        .premultiply(new Quaternion().setFromAxisAngle(localAxis, radians));
      return capture();
    };
    const nod = turnHead(SIDE_AXIS, 0.22);
    const lookLeft = turnHead(GROUND_UP, 0.42);
    const lookRight = turnHead(GROUND_UP, -0.42);
    head.quaternion.copy(neutral);
    gestures.push(
      clip(NPC_ACTION.NOD, [0, 0.24, 0.58], [idle, nod, idle]),
      clip(
        NPC_ACTION.LOOK_AROUND,
        [0, 0.36, 0.54, 1.04, 1.22, 1.62],
        [idle, lookLeft, lookLeft, lookRight, lookRight, idle],
      ),
    );
  }

  const feet = SIDES.flatMap(
    ([side]) => bones.get(`${side}ToeBase`) ?? bones.get(`${side}Foot`) ?? [],
  );
  const y = (foot: Bone) => foot.getWorldPosition(new Vector3()).y;
  const standingFloor = Math.min(...feet.map(y));
  for (const [side, x] of SIDES) {
    aim(`${side}UpLeg`, `${side}Leg`, new Vector3(x * 0.1, -0.1, 1));
    aim(`${side}Leg`, `${side}Foot`, new Vector3(0, -1, 0.1));
    aim(`${side}Foot`, `${side}ToeBase`, new Vector3(0, -0.1, 1));
    aim(`${side}Arm`, `${side}ForeArm`, new Vector3(x * 0.16, -1, 0.23));
    aim(`${side}ForeArm`, `${side}Hand`, new Vector3(0, -0.2, 1));
  }
  if (feet.length && hips.parent) {
    const drop = standingFloor - Math.min(...feet.map(y));
    const at = hips
      .getWorldPosition(new Vector3())
      .addScaledVector(GROUND_UP, drop);
    hips.position.copy(hips.parent.worldToLocal(at));
  }
  const sit = capture();

  for (const [bone, q] of rest) bone.quaternion.copy(q);
  hips.position.copy(restHip);
  model.updateMatrixWorld(true);

  return [
    clip(NPC_ACTION.IDLE, [0, 1], [idle, idle]),
    clip(
      NPC_ACTION.GREET,
      [0, 0.24, 0.43, 0.62, 0.81, 1, 1.26],
      [idle, waveOut, waveIn, waveOut, waveIn, waveOut, idle],
    ),
    clip(NPC_ACTION.SIT, [0, 1], [sit, sit]),
    ...gestures,
  ];
}
