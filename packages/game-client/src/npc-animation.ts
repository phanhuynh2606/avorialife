import {
  AnimationClip,
  type AnimationMixer,
  Bone,
  LoopOnce,
  Object3D,
  Quaternion,
  QuaternionKeyframeTrack,
  SkinnedMesh,
  Vector3,
  VectorKeyframeTrack,
} from "three/webgpu";
import { BENCH_CLIP, BENCH_FRONT } from "./avatar/constants";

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

// Thời lượng clip người chơi ngồi xuống/đứng dậy khỏi ghế
export const SIT_DOWN_SECONDS = 0.75;
export const STAND_UP_SECONDS = 0.65;
// Các mốc giữa clip ngồi xuống: [thời điểm (phần clip), độ gập chân, độ ngả thân]
const SIT_KEYS = [
  [0.22, 0.16, 0.5],
  [0.52, 0.6, 1],
  [0.82, 0.92, 0.4],
] as const;
const SIT_LEAN = 0.42;
// Mép ván xa nhất trên các mẫu ghế (park-bench.glb) và khoảng nhích hông để gối vượt mép.
const BENCH_EDGE = 0.266;
const HIP_FORWARD = 0.035;
const seatedBottom = new WeakMap<SkinnedMesh["geometry"], { low: number; forward: number }>();

function measureSeatedBottom(mesh: SkinnedMesh) {
  const cached = seatedBottom.get(mesh.geometry);
  if (cached !== undefined) return cached;
  const point = new Vector3();
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  const shins = mesh.skeleton.bones.map((bone) => /(?:(?:Left|Right)Leg|Foot|Toe\w*)$/.test(bone.name));
  let low = Infinity, calf = Infinity;
  for (let i = 0; i < position!.count; i++) {
    mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
    let shin = 0;
    for (let k = 0; k < 4; k++) if (shins[skinIndex!.getComponent(i, k)]) shin += skinWeight!.getComponent(i, k);
    // Đùi ngắn thì bắp chân nằm sau mép ván, tính nó là đáy quần sẽ nâng cả người lên khỏi ghế.
    if (shin > 0.5) calf = Math.min(calf, point.z);
    else if (point.z + HIP_FORWARD <= BENCH_EDGE) low = Math.min(low, point.y);
  }
  const seat = { low, forward: Math.max(HIP_FORWARD, BENCH_EDGE + 0.005 - calf) };
  seatedBottom.set(mesh.geometry, seat);
  return seat;
}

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

/** `bench` = kèm clip người chơi ngồi xuống/đứng dậy khỏi ghế (NPC không dùng: bảng động tác NPC lấy theo tên). */
export function createNpcPoseClips(model: Object3D, bench = false, seatHeight = 0.49): AnimationClip[] {
  const bones = new Map<string, Bone>();
  model.traverse((object) => {
    if (object instanceof Bone)
      bones.set(object.name.replace(/^mixamorig:?/, ""), object);
  });
  const hips = bones.get("Hips");
  if (!hips) return [];
  const head = bones.get("Head");
  const spine = bones.get("Spine");
  const spineRest = spine?.quaternion.clone() ?? new Quaternion();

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
  // `tilt` chỉ có ở clip ghế: xương sống không nằm trong `posed` nên clip ngồi/gãi đầu của NPC giữ nguyên
  const tracksOf = (
    times: number[],
    poses: ReturnType<typeof capture>[],
    tilt?: Quaternion[],
  ) => [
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
    ...(spine && tilt
      ? [
          new QuaternionKeyframeTrack(
            `${spine.uuid}.quaternion`,
            times,
            tilt.flatMap((q) => q.toArray()),
          ),
        ]
      : []),
  ];
  const clip = (
    name: string,
    times: number[],
    poses: ReturnType<typeof capture>[],
  ) => new AnimationClip(name, times.at(-1), tracksOf(times, poses));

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

  // Clip người chơi ngồi xuống/đứng dậy: ghế ở ngay sau gót chân nên hông lùi về sau, hai bàn chân
  // ghim tại chỗ (hông dời đúng quãng chân nhích); thân ngả tới lúc khuỵu để giữ thăng bằng.
  const benchClips: AnimationClip[] = [];
  if (bench && feet.length && hips.parent) {
    // Đo đáy quần trên mesh đã skin một lần, vì mốc xương hông không phải mặt tiếp xúc.
    const mesh = model.getObjectByProperty("isSkinnedMesh", true);
    const fit = new Vector3();
    if (mesh instanceof SkinnedMesh) {
      if (spine && head?.parent) {
        // Ngả lưng nhẹ nhưng giữ tầm mắt ngang.
        const gaze = head.getWorldQuaternion(new Quaternion());
        const reach = head.getWorldPosition(new Vector3()).sub(spine.getWorldPosition(new Vector3()));
        aim("Spine", "Head", reach.applyAxisAngle(SIDE_AXIS, -0.16));
        head.quaternion.copy(head.parent.getWorldQuaternion(new Quaternion()).invert().multiply(gaze));
      }
      for (const [side, x] of SIDES) {
        aim(`${side}UpLeg`, `${side}Leg`, new Vector3(x * 0.16, -0.22, 1));
        aim(`${side}Leg`, `${side}Foot`, new Vector3(0, -1, 0.18));
        aim(`${side}Foot`, `${side}ToeBase`, new Vector3(0, -1.45, 1));
        aim(`${side}Arm`, `${side}ForeArm`, new Vector3(x * 0.1, -1, 0.08));
        aim(`${side}ForeArm`, `${side}Hand`, new Vector3(-x * 0.32, -0.57, 1));
      }
      model.updateMatrixWorld(true);
      const { low, forward } = measureSeatedBottom(mesh);
      if (Number.isFinite(low)) fit.set(0, seatHeight - low, forward);
    }
    const seated = capture();
    const relaxed = spine?.quaternion.clone() ?? spineRest;
    // Trừ phần hạ hông đã được bù theo bàn chân trong các mốc khuỵu gối.
    const correction = fit.clone();
    correction.y += Math.min(...feet.map(y)) - standingFloor;
    const footSpots = () =>
      feet.map((foot) => foot.getWorldPosition(new Vector3()));
    posed.forEach(([bone], i) => bone.quaternion.copy(idle.rotations[i]!));
    hips.position.copy(restHip);
    const planted = footSpots();
    const hipsIdle = hips.getWorldPosition(new Vector3());
    const crouch: ReturnType<typeof capture>[] = [];
    const tilt: Quaternion[] = [spineRest];
    const down = [0];
    for (const [at, bend, lean] of SIT_KEYS) {
      posed.forEach(([bone], i) =>
        bone.quaternion.slerpQuaternions(
          idle.rotations[i]!,
          seated.rotations[i]!,
          bend,
        ),
      );
      if (spine && head) {
        // ngả từ tư thế gốc (aim cộng dồn nên phải đặt lại trước khi ngả)
        spine.quaternion.copy(spineRest);
        const reach = head
          .getWorldPosition(new Vector3())
          .sub(spine.getWorldPosition(new Vector3()));
        aim("Spine", "Head", reach.applyAxisAngle(SIDE_AXIS, SIT_LEAN * lean));
      }
      hips.position.copy(restHip);
      const shift = new Vector3();
      footSpots().forEach((spot, k) =>
        shift.add(spot.sub(planted[k]!)),
      );
      hips.position.copy(
        hips.parent.worldToLocal(
          hipsIdle.clone().sub(shift.multiplyScalar(1 / feet.length)).addScaledVector(correction, bend),
        ),
      );
      crouch.push(capture());
      tilt.push(spine?.quaternion.clone() ?? spineRest);
      down.push(at * SIT_DOWN_SECONDS);
    }
    posed.forEach(([bone], i) => bone.quaternion.copy(sit.rotations[i]!));
    hips.position.copy(sit.hip);
    // tư thế ngồi nhưng lùi về sau đúng chỗ đứng: gốc nhân vật đứng yên suốt clip
    const back = hips.parent.worldToLocal(
      hips.parent.localToWorld(sit.hip.clone()).add(new Vector3(0, 0, -BENCH_FRONT)).add(fit),
    );
    const poses = [idle, ...crouch, { hip: back, rotations: seated.rotations }];
    const tiltAll = [...tilt, relaxed];
    const inhale = relaxed.clone().multiply(new Quaternion().setFromAxisAngle(SIDE_AXIS, -0.018));
    const resting = poses[poses.length - 1]!;
    down.push(SIT_DOWN_SECONDS);
    // đứng dậy = diễn ngược, nhanh hơn một chút
    const up = down
      .slice()
      .reverse()
      .map((t) => ((SIT_DOWN_SECONDS - t) / SIT_DOWN_SECONDS) * STAND_UP_SECONDS);
    benchClips.push(
      new AnimationClip(BENCH_CLIP.DOWN, SIT_DOWN_SECONDS, tracksOf(down, poses, tiltAll)),
      // Nhịp thở chỉ đổi góc thân trên, hai đầu vòng lặp khớp clip xuống và lên.
      new AnimationClip(BENCH_CLIP.REST, 4, tracksOf(
        [0, 1, 2, 3, 4],
        [resting, resting, resting, resting, resting],
        [relaxed, relaxed.clone().slerp(inhale, 0.6), inhale, relaxed.clone().slerp(inhale, 0.4), relaxed],
      )),
      new AnimationClip(BENCH_CLIP.UP, STAND_UP_SECONDS, tracksOf(
        up,
        poses.slice().reverse(),
        tiltAll.slice().reverse(),
      )),
    );
  }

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
    ...benchClips,
  ];
}
