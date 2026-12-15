import type { AnimationClip } from "three";

// Tốc độ đế chân theo từng khoảng keyframe (m/s, scale 1), đo từ đỉnh
// đã skin như pet-stride.spec.ts. Đoạn trên không nối nhịp giữa hai chân.
// Phân bổ lại thời gian trong một vòng, giữ nguyên pose và tổng thời lượng.
const CONTACT_SPEED: Readonly<Record<string, readonly number[]>> = {
  dog_run: [1.94, 2.6, 2.1, 1, 2.8, 2.97, 3, 3],
  cat_run: [
    1.41, 0.89, 0.81, 1.1, 1.56, 1.7, 1.7, 1.7, 1.7, 1.7, 1.7, 1.7, 1.7, 2.12,
    2.13, 1.98, 1.83, 1.66, 1.42, 1.32, 0.85,
  ],
  rabbit_ANIM_Rabbit_Gallop: [
    2.84, 2.84, 2.84, 2.84, 2.84, 2.84, 2.81, 2.49, 2.5, 1.6, 3.56,
  ],
};

const calibrated = new WeakMap<AnimationClip, AnimationClip>();

export function petStrideClip(source: AnimationClip): AnimationClip {
  const speeds = CONTACT_SPEED[source.name];
  if (!speeds) return source;
  const cached = calibrated.get(source);
  if (cached) return cached;
  // Các track tĩnh chỉ có hai mốc. Khi đổi GLB, tránh áp một phần đường
  // cong cũ lên các xương có số keyframe khác nhau.
  if (
    source.tracks.some(
      (t) => t.times.length > 2 && t.times.length !== speeds.length + 1,
    )
  )
    return source;
  const clip = source.clone();
  const total = speeds.reduce((sum, value) => sum + value, 0);
  let distance = 0;
  for (let i = 1; i < speeds.length; i++) {
    distance += speeds[i - 1]!;
    const time = (clip.duration * distance) / total;
    for (const track of clip.tracks) {
      if (track.times.length > 2) track.times[i] = time;
    }
  }
  calibrated.set(source, clip);
  return clip;
}
