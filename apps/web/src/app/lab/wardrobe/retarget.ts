import * as THREE from "three/webgpu";
import { createNpcPoseClips } from "@avoria/game-client/npc-animation";

const q = new URLSearchParams(window.location.search);
const swing = Number(q.get("foot") ?? 0.5);
const FOOT_SWING = Number.isFinite(swing)
  ? THREE.MathUtils.clamp(swing, 0, 1)
  : 0.5;

// anims.glb ghi vị trí khớp theo tỉ lệ male_01: giữ riêng Hips.position, xương khác chỉ xoay để không kéo méo thân base mới
export function retarget(
  animations: THREE.AnimationClip[],
  model: THREE.Object3D,
  ref: THREE.Object3D,
) {
  // Xương bàn chân base giữ phẳng (male_01 nghiêng theo đế giày): bù lệch tư thế nghỉ C = Wm⁻¹·Wo,
  // local mới = C(cha)⁻¹ · q · C(xương), nếu không cổ chân bị vặn khi đi.
  const fix = new Map<
    string,
    { parent: THREE.Quaternion; self: THREE.Quaternion }
  >();
  model.updateMatrixWorld(true);
  ref.updateMatrixWorld(true);
  const offset = (name: string) => {
    const o = model.getObjectByName(name),
      m = ref.getObjectByName(name);
    if (!o || !m) return new THREE.Quaternion();
    return m
      .getWorldQuaternion(new THREE.Quaternion())
      .invert()
      .multiply(o.getWorldQuaternion(new THREE.Quaternion()));
  };
  model.traverse((b) => {
    if (!(b as THREE.Bone).isBone || !b.parent) return;
    const self = offset(b.name),
      parent = offset(b.parent.name);
    if (
      self.angleTo(new THREE.Quaternion()) > 0.01 ||
      parent.angleTo(new THREE.Quaternion()) > 0.01
    )
      fix.set(b.name, { parent: parent.invert(), self });
  });
  const rotation = new THREE.Quaternion();
  const clips = animations
    .filter((a) => a.name !== "sit")
    .map((a) => {
      const c = a.clone();
      c.tracks = c.tracks.filter(
        (t) =>
          (!t.name.endsWith(".position") || t.name.endsWith("Hips.position")) &&
          !/Toe(Base|_End)\.quaternion$/.test(t.name) &&
          // như PresetAvatar: bỏ kênh ngón tay, ngón giữ tư thế thả lỏng
          (q.has("fingers") ||
            !/Hand(Thumb|Index|Middle|Ring|Pinky)/.test(t.name)),
      );
      for (const t of c.tracks) {
        // Giữ nhân vật trong khung hình vì clip vault gốc di chuyển gần 5 m.
        if (
          t.name.endsWith("Hips.position") &&
          (a.name === "vault" || a.name === "sit")
        ) {
          for (let i = 0; i < t.values.length; i += 3) {
            t.values[i] = 0;
            t.values[i + 2] = 0;
          }
        }
        const f =
          t.name.endsWith(".quaternion") &&
          fix.get(t.name.slice(0, -".quaternion".length));
        if (!f) continue;
        for (let i = 0; i < t.values.length; i += 4) {
          rotation
            .fromArray(t.values, i)
            .premultiply(f.parent)
            .multiply(f.self)
            .toArray(t.values, i);
        }
      }
      // Clip làm cho giày đế dày: chân nhấc lên chúc mũi rất sâu, chân trần/dép lộ cổ chân gập -> giảm còn FOOT_SWING biên độ quanh tư thế nghỉ
      if (a.name === "walk" || a.name === "run") {
        for (const t of c.tracks) {
          const bone =
            /(Left|Right)Foot\.quaternion$/.test(t.name) &&
            model.getObjectByName(t.name.slice(0, -".quaternion".length));
          if (!bone) continue;
          for (let i = 0; i < t.values.length; i += 4) {
            rotation.fromArray(t.values, i);
            rotation
              .slerp(bone.quaternion, 1 - FOOT_SWING)
              .toArray(t.values, i);
          }
        }
      }
      return c;
    });
  const sit = gameSit(model);
  return sit ? [...clips, sit] : clips;
}

/** Game dựng dáng ngồi bằng code, không dùng clip sit trong anims.glb. */
function gameSit(model: THREE.Object3D) {
  const sit = createNpcPoseClips(model).find((c) => c.name === "sit");
  if (!sit) return;
  const feet: [THREE.Object3D, THREE.Quaternion][] = [];
  const saved: [THREE.Object3D, THREE.Quaternion][] = [];
  model.traverse((o) => {
    saved.push([o, o.quaternion.clone()]);
    if (/(Left|Right)Foot$/.test(o.name))
      feet.push([o, o.getWorldQuaternion(new THREE.Quaternion())]);
  });
  const track = (o: THREE.Object3D) =>
    sit.tracks.find((t) => t.name === o.uuid + ".quaternion");
  for (const [o] of saved) {
    const pose = track(o);
    if (pose) o.quaternion.fromArray(pose.values);
  }
  model.updateMatrixWorld(true);
  // Bàn chân base đặt phẳng sẵn, hướng xương mũi chân khác male_01 nên giữ nguyên thế phẳng đó.
  for (const [foot, flat] of feet) {
    const local = foot
      .parent!.getWorldQuaternion(new THREE.Quaternion())
      .invert()
      .multiply(flat);
    const pose = track(foot);
    for (let i = 0; pose && i < pose.values.length; i += 4)
      local.toArray(pose.values, i);
  }
  for (const [o, q] of saved) o.quaternion.copy(q);
  model.updateMatrixWorld(true);
  return sit;
}
