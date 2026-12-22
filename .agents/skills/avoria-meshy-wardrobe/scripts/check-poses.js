import { AnimationMixer, Quaternion, SkinnedMesh, Vector3, Vector4 } from "three";
import { GLTFLoader } from "/three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "/three/examples/jsm/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "/three/examples/jsm/libs/meshopt_decoder.module.js";

function check(condition, message) {
  if (!condition) throw new Error(message);
}

// Match WardrobeLab.tsx defaults. Keep the rest-pose offsets fixed across clips.
function retarget(clips, model, ref) {
  const offsets = new Map();
  model.traverse((b) => {
    const other = ref.getObjectByName(b.name);
    if (!b.isBone || !other) return;
    const q = other
      .getWorldQuaternion(new Quaternion())
      .invert()
      .multiply(b.getWorldQuaternion(new Quaternion()));
    offsets.set(b.name, q);
  });
  const rot = new Quaternion();
  for (const clip of clips) {
    clip.tracks = clip.tracks.filter(
      (t) =>
        (!t.name.endsWith(".position") || t.name.endsWith("Hips.position")) &&
        !/Toe(Base|_End)\.quaternion$|Hand(Thumb|Index|Middle|Ring|Pinky)/.test(t.name),
    );
    for (const t of clip.tracks) {
      const b = model.getObjectByName(t.name.slice(0, t.name.lastIndexOf(".")));
      check(b?.isBone, "Base thiếu xương cho kênh " + t.name);
      check(offsets.has(b.name), "Thiếu xương tham chiếu cho " + b.name);
      if (t.name.endsWith("Hips.position") && ["vault", "sit"].includes(clip.name)) {
        for (let i = 0; i < t.values.length; i += 3) t.values[i] = t.values[i + 2] = 0;
      }
      if (!t.name.endsWith(".quaternion")) continue;
      const c = offsets.get(b.name) ?? new Quaternion();
      const p = offsets.get(b.parent.name)?.clone().invert() ?? new Quaternion();
      const fix = c.angleTo(new Quaternion()) > 0.01 || p.angleTo(new Quaternion()) > 0.01;
      for (let i = 0; i < t.values.length; i += 4) {
        rot.fromArray(t.values, i);
        if (fix) rot.premultiply(p).multiply(c);
        if (/(Left|Right)Foot$/.test(b.name) && ["walk", "run"].includes(clip.name))
          rot.slerp(b.quaternion, 0.5);
        rot.toArray(t.values, i);
      }
    }
  }
}

function prepare(part, skeleton, shoulders) {
  check(part.isSkinnedMesh, "Món đồ có mesh chưa rig: " + part.name);
  check(
    part.skeleton.bones.length === skeleton.bones.length &&
      part.skeleton.bones.every(
        (b, i) =>
          b.name === skeleton.bones[i].name &&
          part.skeleton.boneInverses[i].elements.every(
            (v, j) => Math.abs(v - skeleton.boneInverses[i].elements[j]) < 1e-5,
          ),
      ),
    "Sai tên, thứ tự khớp hoặc inverse bind: " + part.name,
  );
  const mesh = new SkinnedMesh(part.geometry, part.material);
  mesh.bind(skeleton, part.bindMatrix);
  mesh.name = part.name;
  mesh.updateMatrixWorld(true);
  const { position, skinWeight, skinIndex, uv } = part.geometry.attributes;
  const index = part.geometry.index;
  check(
    index && index.count % 3 === 0 && skinWeight.itemSize === 4 && skinIndex.itemSize === 4,
    "Kiểm tra index và 4 kênh skin của GLB",
  );
  if (part.material.map) check(uv && uv.array.every(Number.isFinite), "Thiếu hoặc sai UV");
  const rest = Array.from({ length: position.count }, (_, i) => {
    let sum = 0;
    for (let j = 0; j < 4; j++) {
      const w = skinWeight.getComponent(i, j);
      check(
        w >= 0 && Number.isFinite(w) && skeleton.bones[skinIndex.getComponent(i, j)],
        "Sai joint/weight tại đỉnh " + i,
      );
      sum += w;
    }
    check(Math.abs(sum - 1) < 1e-4, "Weight chưa chuẩn hóa tại đỉnh " + i);
    return new Vector3().fromBufferAttribute(position, i);
  });
  const faces = [],
    used = new Set();
  for (let i = 0; i < index.count; i += 3) {
    const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const [a, b, c] = ids.map((k) => rest[k]);
    const m = a.clone().add(b).add(c).divideScalar(3);
    check(Number.isFinite(m.lengthSq()), "Tọa độ đỉnh không hợp lệ");
    if (shoulders && !(Math.abs(m.x) > 0.105 && Math.abs(m.x) < 0.33 && m.y > 1.01 && m.y < 1.297)) continue;
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    if (n.lengthSq() < 1e-20) continue;
    for (const id of ids) used.add(id);
    faces.push({ ids, n: n.normalize(), triangle: i / 3 });
  }
  return { mesh, rest, used, faces, posed: rest.map((v) => v.clone()), triangles: index.count / 3 };
}

const ab = new Vector3(),
  ac = new Vector3(),
  expected = new Vector3(),
  v = new Vector4();
function scan(part, result, time) {
  const { mesh, rest, used, faces, posed } = part;
  for (const i of used) mesh.applyBoneTransform(i, posed[i].copy(rest[i]));
  for (const { ids, n, triangle } of faces) {
    const a = posed[ids[0]],
      b = posed[ids[1]],
      c = posed[ids[2]];
    const normal = ab.subVectors(b, a).cross(ac.subVectors(c, a));
    expected.set(0, 0, 0);
    // w=0 rotates each rest normal without translating it. Compare in the same posed space.
    for (const id of ids) expected.add(mesh.applyBoneTransform(id, v.set(n.x, n.y, n.z, 0)));
    const area = -normal.dot(expected.normalize()) * 5e5;
    check(Number.isFinite(area), "Tọa độ biến dạng không hợp lệ");
    if (area > 0) {
      result.faces++;
      if (area > result.maxMm2)
        Object.assign(result, { maxMm2: area, seconds: time, part: mesh.name, triangle });
    }
  }
}

export async function run(shoulders) {
  const draco = new DRACOLoader();
  const loader = new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);
  const [base, ref, anim, item] = await Promise.all(
    ["base", "ref", "anims", "item"].map((x) => loader.loadAsync("/" + x + ".glb")),
  );
  draco.dispose();
  check(!item.animations.length && anim.animations.length, "Món đồ cần dùng animation chung");
  const skeleton = base.scene.getObjectByProperty("isSkinnedMesh", true)?.skeleton;
  check(skeleton, "Base chưa rig");
  check(
    base.scene.getObjectByName("Body_Head") && base.scene.getObjectByName("Body_Torso"),
    "Cần base modular của Wardrobe Lab có Body_Head và Body_Torso",
  );
  const parts = [];
  item.scene.traverse((o) => {
    if (o.isMesh) parts.push(prepare(o, skeleton, shoulders));
  });
  const tested = parts.reduce((s, p) => s + p.faces.length, 0);
  check(tested > 0, "Không thấy tam giác trong vùng kiểm tra");
  retarget(anim.animations, base.scene, ref.scene);
  const mixer = new AnimationMixer(base.scene);
  const clips = {};
  let samples = 0,
    suspectFrames = 0;
  for (const clip of anim.animations) {
    const times = [...new Set(clip.tracks.flatMap((t) => Array.from(t.times)))].sort((a, b) => a - b);
    check(
      times.length > 0 && clip.tracks.some((t) => t.name.endsWith("Hips.quaternion")),
      "Thiếu kênh Hips ở " + clip.name,
    );
    const result = { samples: times.length, frames: 0, faces: 0, maxMm2: 0 };
    const action = mixer.clipAction(clip).play();
    for (const time of times) {
      action.time = time;
      action.paused = true;
      mixer.update(0);
      base.scene.updateMatrixWorld(true);
      const prev = result.faces;
      for (const part of parts) scan(part, result, time);
      if (result.faces > prev) result.frames++;
    }
    action.stop();
    samples += times.length;
    suspectFrames += result.frames;
    clips[clip.name] = result;
  }
  return {
    bones: skeleton.bones.length,
    primitives: parts.length,
    triangles: parts.reduce((s, p) => s + p.triangles, 0),
    tested,
    region: shoulders ? "game-v3 shoulders" : "all",
    samples,
    suspectFrames,
    clips,
  };
}
