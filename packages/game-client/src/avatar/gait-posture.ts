import {
  AnimationClip,
  AnimationMixer,
  LoopOnce,
  Quaternion,
  Vector3,
  type Object3D,
} from "three/webgpu";
import { clone } from "three/addons/utils/SkeletonUtils.js";

const GAITS = new Set(["idle", "walk", "run", "run_to_walk"]);

/** Level a low resting gaze and counter the jog's lean, without changing the body or tool clips. */
export function alignGaitHead(
  clip: AnimationClip,
  model: Object3D,
  walk: AnimationClip | undefined,
  run: AnimationClip | undefined,
) {
  if (!walk || !run || !GAITS.has(clip.name)) return;
  const neckTrack = clip.tracks.find((track) =>
    track.name.endsWith("Neck.quaternion"),
  );
  const headTrack = clip.tracks.find((track) =>
    track.name.endsWith("Head.quaternion"),
  );
  if (!neckTrack || !headTrack) return;
  const pose = clone(model);
  pose.updateMatrixWorld(true);
  const head = pose.getObjectByName(
    headTrack.name.replace(/\.quaternion$/, ""),
  );
  const neck = pose.getObjectByName(
    neckTrack.name.replace(/\.quaternion$/, ""),
  );
  if (!head?.parent || !neck?.parent) return;
  const localGaze = new Vector3(0, 0, 1).applyQuaternion(
    head.getWorldQuaternion(new Quaternion()).invert(),
  );
  const direction = new Vector3();
  const world = new Quaternion();
  const gaze = () =>
    direction
      .copy(localGaze)
      .applyQuaternion(head.getWorldQuaternion(world))
      .normalize();
  const meanPitch = (source: AnimationClip) => {
    const mixer = new AnimationMixer(pose);
    mixer.clipAction(source).play();
    let pitch = 0;
    for (let frame = 0; frame < 120; frame++) {
      mixer.setTime((source.duration * frame) / 120);
      pose.updateMatrixWorld(true);
      const forward = gaze();
      pitch += Math.atan2(forward.y, Math.hypot(forward.x, forward.z));
    }
    mixer.stopAllAction();
    return pitch / 120;
  };
  const walkPitch = meanPitch(walk);
  const targetPitch =
    walkPitch < (-5 * Math.PI) / 180 ? (-1.5 * Math.PI) / 180 : walkPitch;
  const baseLift = targetPitch - walkPitch;
  let lift = 0;
  if (clip.name === "idle") {
    const idlePitch = meanPitch(clip);
    if (baseLift === 0 && idlePitch <= (10 * Math.PI) / 180) return;
    lift = targetPitch - idlePitch;
  } else if (clip.name === "walk") {
    if (baseLift === 0) return;
    lift = baseLift;
  } else lift = walkPitch - meanPitch(run);
  const mixer = new AnimationMixer(pose);
  const action = mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
  action.clampWhenFinished = true;
  const times = Float32Array.from(
    [...new Set([...neckTrack.times, ...headTrack.times])].sort(
      (a, b) => a - b,
    ),
  );
  const values = [
    new Float32Array(times.length * 4),
    new Float32Array(times.length * 4),
  ];
  const axis = new Vector3();
  const parent = new Quaternion();
  const correction = new Quaternion();
  times.forEach((time, frame) => {
    mixer.setTime(time);
    pose.updateMatrixWorld(true);
    axis.crossVectors(gaze(), new Vector3(0, 1, 0)).normalize();
    const weight =
      clip.name === "run_to_walk" ? (1 - time / clip.duration) ** 2 : 1;
    const angle =
      clip.name === "run" || clip.name === "run_to_walk"
        ? baseLift + lift * weight
        : lift;
    // Share the counter-rotation between neck and skull so the chin does not fold into the collar.
    [neck, head].forEach((bone, i) => {
      correction.setFromAxisAngle(axis, angle * (i === 0 ? 0.6 : 0.4));
      bone.parent!.getWorldQuaternion(parent);
      correction.premultiply(parent.clone().invert()).multiply(parent);
      bone.quaternion.premultiply(correction).normalize();
      bone.quaternion.toArray(values[i]!, frame * 4);
      pose.updateMatrixWorld(true);
    });
  });
  mixer.stopAllAction();
  [neckTrack, headTrack].forEach((track, i) => {
    track.times = times;
    track.values = values[i]!;
  });
}
