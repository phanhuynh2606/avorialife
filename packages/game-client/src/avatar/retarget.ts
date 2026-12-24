import * as THREE from "three/webgpu";
import { createNpcPoseClips } from "../npc-animation";

const FOOT_SWING = 0.5;

// anims.glb ghi vị trí khớp theo tỉ lệ male_01: giữ riêng Hips.position, xương khác chỉ xoay để không kéo méo thân base mới
export function clipFitter(model: THREE.Object3D, ref: THREE.Object3D) {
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
  return (a: THREE.AnimationClip) => {
    const c = a.clone();
    c.tracks = c.tracks.filter(
      (t) =>
        (!t.name.endsWith(".position") || t.name.endsWith("Hips.position")) &&
        !/Toe(Base|_End)\.quaternion$/.test(t.name) &&
        // như PresetAvatar: bỏ kênh ngón tay, ngón giữ tư thế thả lỏng
        !/Hand(Thumb|Index|Middle|Ring|Pinky)/.test(t.name),
    );
    for (const t of c.tracks) {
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
  };
}

/** Lab xem từng clip tại chỗ, không qua bước cân chân của game. */
export function retarget(animations: THREE.AnimationClip[], model: THREE.Object3D, ref: THREE.Object3D) {
  const fit = clipFitter(model, ref);
  const clips = animations.filter((a) => a.name !== "sit").map((a) => {
    const c = fit(a);
    // Giữ nhân vật trong khung hình vì clip vault gốc di chuyển gần 5 m.
    if (a.name === "vault")
      for (const t of c.tracks)
        if (t.name.endsWith("Hips.position"))
          for (let i = 0; i < t.values.length; i += 3) t.values[i] = t.values[i + 2] = 0;
    return c;
  });
  return [...clips, ...posedClips(model).filter((c) => c.name === "sit")];
}

/** Dáng ngồi game dựng bằng code. Bàn chân base đặt phẳng sẵn, hướng xương mũi chân khác male_01 nên giữ nguyên thế phẳng đó. */
export function posedClips(model: THREE.Object3D, bench = false, seatHeight?: number) {
  const clips = createNpcPoseClips(model, bench, seatHeight);
  const saved: [THREE.Object3D, THREE.Quaternion, THREE.Vector3][] = [];
  const feet: { foot: THREE.Object3D; flat: THREE.Quaternion; y: number; length: number }[] = [];
  model.updateMatrixWorld(true);
  model.traverse((o) => {
    saved.push([o, o.quaternion.clone(), o.position.clone()]);
    if (/(Left|Right)Foot$/.test(o.name)) {
      const at = o.getWorldPosition(new THREE.Vector3());
      const toe = o.children.find((c) => /ToeBase$/.test(c.name))?.getWorldPosition(new THREE.Vector3()) ?? at;
      feet.push({ foot: o, flat: o.getWorldQuaternion(new THREE.Quaternion()), y: at.y, length: Math.hypot(toe.x - at.x, toe.z - at.z) });
    }
  });
  const parent = new THREE.Quaternion();
  const pitch = new THREE.Quaternion();
  const side = new THREE.Vector3(1, 0, 0);
  for (const clip of clips) {
    if (!/^(sit|bench_)/.test(clip.name)) continue;
    const turns = saved.flatMap(([o]) => {
      const t = clip.tracks.find((t) => t.name === o.uuid + ".quaternion");
      return t ? [{ o, t, at: new THREE.QuaternionLinearInterpolant(t.times, t.values, 4, new Float32Array(4)) }] : [];
    });
    const hip = saved.flatMap(([o]) => {
      const t = clip.tracks.find((t) => t.name === o.uuid + ".position");
      return t ? [{ o, at: new THREE.LinearInterpolant(t.times, t.values, 3, new Float32Array(3)) }] : [];
    });
    for (const { foot, flat, y, length } of feet) {
      const own = turns.find(({ o }) => o === foot)?.t;
      own?.times.forEach((time, i) => {
        for (const { o, at } of turns) o.quaternion.fromArray(at.evaluate(time) as unknown as number[]);
        for (const { o, at } of hip) o.position.fromArray(at.evaluate(time) as unknown as number[]);
        model.updateMatrixWorld(true);
        // Ghế cao hơn cẳng chân thì chúc mũi cho chạm sàn, giữ phẳng là chân treo lơ lửng.
        const lift = foot.getWorldPosition(new THREE.Vector3()).y - y;
        pitch.setFromAxisAngle(side, clip.name === "sit" || !length ? 0 : Math.asin(THREE.MathUtils.clamp((lift - 0.015) / length, 0, 0.8)));
        foot.parent!.getWorldQuaternion(parent).invert().multiply(pitch).multiply(flat).toArray(own.values, i * 4);
      });
    }
  }
  for (const [o, q, p] of saved) {
    o.quaternion.copy(q);
    o.position.copy(p);
  }
  model.updateMatrixWorld(true);
  return clips;
}
