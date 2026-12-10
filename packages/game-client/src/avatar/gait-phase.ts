import { AnimationClip, Object3D, Quaternion } from "three/webgpu";

const GAITS = new Set(["idle", "walk", "run", "run_to_walk"]);

/** Enter a gait on the same supporting leg instead of restarting every clip at frame zero. */
export function matchGaitPhase(
  model: Object3D,
  target: AnimationClip,
  from: string,
): number {
  if (!GAITS.has(from) || !GAITS.has(target.name) || target.name === "idle")
    return 0;
  const tracks = target.tracks.filter((track) =>
    /(?:UpLeg|Leg|Foot)\.quaternion$/.test(track.name),
  );
  const samples = tracks.flatMap((track) => {
    const bone = model.getObjectByName(track.name.replace(/\.quaternion$/, ""));
    return bone
      ? [
          {
            current: bone.quaternion.clone(),
            sample: track.InterpolantFactoryMethodLinear(),
          },
        ]
      : [];
  });
  if (!samples.length) return 0;
  const q = new Quaternion();
  let best = Infinity;
  let phase = 0;
  for (let i = 0; i < 120; i++) {
    const candidate = i / 120;
    let cost = 0;
    for (const { current, sample } of samples) {
      const angle = current.angleTo(
        q.fromArray(sample.evaluate(candidate * target.duration)),
      );
      cost += angle * angle;
    }
    if (cost < best) {
      best = cost;
      phase = candidate;
    }
  }
  return phase;
}
