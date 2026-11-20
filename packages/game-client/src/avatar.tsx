// Nhân vật Mixamo (public/models/avatar/<giới tính>/): body.glb (thân + xương + động tác) + mỗi món đồ 1 file, tóc rời gắn xương đầu.
// Cập nhật đồ = user export avatar_<giới tính>.glb từ Blender rồi chạy scripts/split-avatar.py (xem skill avoria-avatar-pipeline).
import { Suspense, useEffect, useMemo, useRef } from "react";
import { AVATAR_ITEMS } from "./avatar-items";
import { useAnimations, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { prepareAvatarArmProportions } from "./avatar-proportions";
import { buildToolGroup, type ToolId } from "./tools";

export type AvatarOutfit = {
  top?: { style?: string; color?: string };
  bottom?: { style?: string; color?: string };
  shoes?: { style?: string };
};

const AV = "/models/avatar";
const AV_VER = "?v=20";
export const AVATAR_CLIPS = ["idle", "walk", "run", "waving", "jumping", "digging", "planting", "watering", "pick_fruit", "nho_co", "hai_khe", "driving"] as const;
export type AvatarClip = (typeof AVATAR_CLIPS)[number];

type HandBone = "mixamorigRightHand" | "mixamorigLeftHand";
const HANDS: HandBone[] = ["mixamorigRightHand", "mixamorigLeftHand"];

const UP = new THREE.Vector3(0, 1, 0);
const _pR = new THREE.Vector3();
const _pL = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _mat = new THREE.Matrix4();

const CLIP_TOOLS: Partial<Record<AvatarClip, { id: ToolId; hand?: HandBone; pos: [number, number, number]; rot: [number, number, number]; scale?: number }>> = {
  watering: { id: "tool_watering_can", pos: [0, 0.34, 0.02], rot: [Math.PI + 0.45, 0, 0], scale: 0.85 },
  pick_fruit: { id: "item_harvest_basket", hand: "mixamorigLeftHand", pos: [-0.02, 0.38, 0.02], rot: [Math.PI, 0, 0], scale: 0.8 },
  hai_khe: { id: "item_harvest_basket", hand: "mixamorigLeftHand", pos: [-0.02, 0.40, 0.02], rot: [Math.PI, 0, 0], scale: 0.8 },
};

const LOOPS = new Set<AvatarClip>(["idle", "walk", "run", "driving"]);
// Cao chuẩn theo Art Bible (Notion 29): file Mixamo/Meshy cao bao nhiêu cũng phóng về đúng 1,6 m tới đỉnh đầu
const AVATAR_HEIGHT = 1.6;

/** `onFinished`: clip không lặp (gieo, tưới…) chạy xong 1 lần thì gọi để người dùng đổi về idle. */
export function Avatar({ clip = "idle", face = "male", hair = "#3a2a24", outfit, timeScale = 1, onFinished, nonce }: { clip?: AvatarClip; nonce?: number; face?: "male" | "female"; hair?: string; outfit?: AvatarOutfit; timeScale?: number; onFinished?: () => void }) {
  const { scene, animations } = useGLTF(`${AV}/${face}/body.glb${AV_VER}`);
  const hairFile = face === "female" ? "hair_female_02.glb" : "hair_male_01.glb";
  const hairScene = useGLTF(`${AV}/${hairFile}${AV_VER}`).scene;
  // Clip Mixamo có root motion: khoá mặt phẳng ngang của hông để đi tại chỗ (Armature xoay +90° quanh X nên local Z là chiều cao)
  const clips = useMemo(() => {
    const base = scene.getObjectByName("Base_male") || scene.getObjectByName("Base_female")
      ? animations.map((a) => a.clone())
      : prepareAvatarArmProportions(scene, animations);
    return base.map((c) => {
      for (const t of c.tracks) {
        if (!t.name.endsWith("Hips.position")) continue;
        const v = t.values;
        for (let i = 0; i < v.length; i += 3) { v[i] = v[0]!; v[i + 1] = v[1]!; }
      }
      return c;
    });
  }, [scene, animations]);
  const { actions, mixer } = useAnimations(clips, scene);
  const done = useRef(onFinished);
  done.current = onFinished;

  useMemo(() => {
    // đo đỉnh đầu (xương HeadTop_End) ở tư thế gốc rồi phóng cả nhân vật; đo 1 lần vì scene được cache dùng lại
    if (scene.userData.fitted) return;
    scene.scale.setScalar(1);
    scene.updateMatrixWorld(true);
    const top = scene.getObjectByName("mixamorigHeadTop_End") ?? scene.getObjectByName("mixamorigHead");
    const h = top ? top.getWorldPosition(new THREE.Vector3()).y : 0;
    if (h > 0.1) scene.scale.setScalar(AVATAR_HEIGHT / h);
    scene.userData.fitted = true;
  }, [scene]);

  useMemo(() => {
    // Tóc cùng không gian với đỉnh mesh lúc bind: đổi sang toạ độ xương đầu như skin tính (boneInverse·bindMatrix); gắn 1 lần
    let skin: THREE.SkinnedMesh | undefined;
    let headIdx = -1;
    scene.traverse((o) => {
      const s = o as THREE.SkinnedMesh;
      if (!s.isSkinnedMesh || skin) return;
      const idx = s.skeleton.bones.findIndex((b) => b.name === "mixamorigHead");
      if (idx >= 0) {
        skin = s;
        headIdx = idx;
      }
    });
    if (!skin || headIdx < 0 || (hairScene.parent && (hairScene.parent as THREE.Bone).isBone)) return;
    hairScene.updateMatrixWorld(true);
    hairScene.matrix.copy(skin.skeleton.boneInverses[headIdx]!).multiply(skin.bindMatrix).multiply(hairScene.matrixWorld);
    hairScene.matrix.decompose(hairScene.position, hairScene.quaternion, hairScene.scale);
    skin.skeleton.bones[headIdx]!.add(hairScene);
  }, [scene, hairScene]);

  // món không có file thật thì về đồ mặc định (catalog có nhiều style hơn số đồ đã dựng)
  const owned: readonly string[] = AVATAR_ITEMS[face];
  const pick = (name: string, fallback: string | null) => (owned.includes(name) ? name : fallback);
  const top = pick(`top_${outfit?.top?.style ?? "tee"}`, "top_tee");
  const bottomStyle = outfit?.bottom?.style ?? "short";
  const bottom = pick(`bottom_${bottomStyle === "shorts" ? "short" : bottomStyle}`, "bottom_short");
  const shoes = pick(`shoes_${outfit?.shoes?.style ?? "barefoot"}`, null);

  useEffect(() => {
    hairScene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (!m) return;
      o.castShadow = true;
      if (m.name.startsWith("hair_mat")) m.color.set(hair);
    });
    scene.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      o.castShadow = true;
      o.frustumCulled = false; // skin động: bbox lúc bind không theo tư thế, tránh bị cắt mất khi sát mép màn hình
    });
  }, [scene, hairScene, hair]);

  useEffect(() => {
    // Gắn dụng cụ tương ứng vào xương tay phải/trái theo từng động tác (chỉ hiện khi đang làm động tác)
    const spec = CLIP_TOOLS[clip];
    const targetHand = spec?.hand ?? "mixamorigRightHand";
    for (const handName of HANDS) {
      const hand = scene.getObjectByName(handName);
      if (!hand) continue;
      let holder = hand.getObjectByName("toolHolder") as THREE.Group | undefined;
      if (!holder) {
        if (!spec || handName !== targetHand) continue;
        holder = new THREE.Group();
        holder.name = "toolHolder";
        // Bù scale của xương Mixamo (thường theo cm) để dụng cụ dựng theo mét giữ đúng kích thước thật
        hand.updateMatrixWorld(true);
        const ws = new THREE.Vector3();
        hand.getWorldScale(ws);
        holder.scale.setScalar(1 / Math.max(ws.x, 1e-4));
        hand.add(holder);
      }
      for (const child of holder.children) child.visible = false;
      if (!spec || handName !== targetHand) continue;
      let mesh = holder.getObjectByName(spec.id);
      if (!mesh) {
        mesh = buildToolGroup(spec.id).group;
        mesh.name = spec.id;
        holder.add(mesh);
      }
      mesh.position.set(...spec.pos);
      mesh.rotation.set(...spec.rot);
      mesh.scale.setScalar(spec.scale ?? 1);
      mesh.visible = true;
    }
    // Xẻng xúc 2 tay: gắn thẳng lên scene để useFrame căn nối từ tay phải → tay trái mỗi khung hình
    let shovel = scene.getObjectByName("twoHand_tool_shovel");
    if (clip === "digging" && !shovel) {
      shovel = buildToolGroup("tool_shovel").group;
      shovel.name = "twoHand_tool_shovel";
      scene.add(shovel);
    }
    if (shovel) shovel.visible = clip === "digging";
  }, [scene, clip]);

  useFrame(() => {
    if (clip !== "digging") return;
    const shovel = scene.getObjectByName("twoHand_tool_shovel");
    const handR = scene.getObjectByName("mixamorigRightHandMiddle1") ?? scene.getObjectByName("mixamorigRightHand");
    const handL = scene.getObjectByName("mixamorigLeftHandMiddle1") ?? scene.getObjectByName("mixamorigLeftHand");
    if (!shovel || !handR || !handL) return;
    scene.updateMatrixWorld(true);
    handR.getWorldPosition(_pR);
    handL.getWorldPosition(_pL);
    scene.worldToLocal(_pR);
    scene.worldToLocal(_pL);
    // Quy đổi sang đơn vị mét trong local space của scene (bù scene.scale) để đẩy khớp lòng bàn tay
    const u = 1 / Math.max(scene.scale.x, 1e-4);
    _pR.z += 0.06 * u;
    _pL.z += 0.07 * u;
    _pL.y -= 0.04 * u;
    _dir.subVectors(_pL, _pR);
    if (_dir.lengthSq() < 1e-6) return;
    _dir.normalize();
    const s = 1.05 * u;
    shovel.scale.setScalar(s);
    // Khóa mặt lõm (+Z của xẻng) luôn hướng lên trên để đúng dáng xúc đất
    _y.copy(_dir).negate();
    _x.crossVectors(UP, _y).normalize();
    _z.crossVectors(_x, _y).normalize();
    shovel.quaternion.setFromRotationMatrix(_mat.makeBasis(_x, _y, _z));
    shovel.position.copy(_pR).addScaledVector(_dir, 0.93 * s);
  });

  useEffect(() => {
    const a = actions[clip];
    // Dừng hẳn các clip đã mờ hết để mixer không cập nhật vô ích
    for (const x of Object.values(actions)) if (x && x !== a && x.getEffectiveWeight() === 0) x.stop();
    if (!a) return;
    const once = !LOOPS.has(clip);
    a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    a.clampWhenFinished = once;
    a.reset().fadeIn(0.2).play();
    const fin = (e: { action: THREE.AnimationAction }) => void (e.action === a && done.current?.());
    mixer.addEventListener("finished", fin);
    return () => {
      mixer.removeEventListener("finished", fin);
      a.fadeOut(0.2);
    };
  }, [actions, mixer, clip, nonce]);
  useEffect(() => {
    // Gắn dụng cụ tương ứng vào xương tay phải/trái theo từng động tác (chỉ hiện khi đang làm động tác)
    const spec = CLIP_TOOLS[clip];
    const targetHand = spec?.hand ?? "mixamorigRightHand";
    for (const handName of HANDS) {
      const hand = scene.getObjectByName(handName);
      if (!hand) continue;
      let holder = hand.getObjectByName("toolHolder") as THREE.Group | undefined;
      if (!holder) {
        if (!spec || handName !== targetHand) continue;
        holder = new THREE.Group();
        holder.name = "toolHolder";
        // Bù scale của xương Mixamo (thường theo cm) để dụng cụ dựng theo mét giữ đúng kích thước thật
        hand.updateMatrixWorld(true);
        const ws = new THREE.Vector3();
        hand.getWorldScale(ws);
        holder.scale.setScalar(1 / Math.max(ws.x, 1e-4));
        hand.add(holder);
      }
      for (const child of holder.children) child.visible = false;
      if (!spec || handName !== targetHand) continue;
      let mesh = holder.getObjectByName(spec.id);
      if (!mesh) {
        mesh = buildToolGroup(spec.id).group;
        mesh.name = spec.id;
        holder.add(mesh);
      }
      mesh.position.set(...spec.pos);
      mesh.rotation.set(...spec.rot);
      mesh.scale.setScalar(spec.scale ?? 1);
      mesh.visible = true;
    }
    // Xẻng xúc 2 tay: gắn thẳng lên scene để useFrame căn nối từ tay phải → tay trái mỗi khung hình
    let shovel = scene.getObjectByName("twoHand_tool_shovel");
    if (clip === "digging" && !shovel) {
      shovel = buildToolGroup("tool_shovel").group;
      shovel.name = "twoHand_tool_shovel";
      scene.add(shovel);
    }
    if (shovel) shovel.visible = clip === "digging";
  }, [scene, clip]);

  useFrame(() => {
    if (clip !== "digging") return;
    const shovel = scene.getObjectByName("twoHand_tool_shovel");
    const handR = scene.getObjectByName("mixamorigRightHandMiddle1") ?? scene.getObjectByName("mixamorigRightHand");
    const handL = scene.getObjectByName("mixamorigLeftHandMiddle1") ?? scene.getObjectByName("mixamorigLeftHand");
    if (!shovel || !handR || !handL) return;
    scene.updateMatrixWorld(true);
    handR.getWorldPosition(_pR);
    handL.getWorldPosition(_pL);
    scene.worldToLocal(_pR);
    scene.worldToLocal(_pL);
    // Quy đổi sang đơn vị mét trong local space của scene (bù scene.scale) để đẩy khớp lòng bàn tay
    const u = 1 / Math.max(scene.scale.x, 1e-4);
    _pR.z += 0.06 * u;
    _pL.z += 0.07 * u;
    _pL.y -= 0.04 * u;
    _dir.subVectors(_pL, _pR);
    if (_dir.lengthSq() < 1e-6) return;
    _dir.normalize();
    const s = 1.05 * u;
    shovel.scale.setScalar(s);
    // Khóa mặt lõm (+Z của xẻng) luôn hướng lên trên để đúng dáng xúc đất
    _y.copy(_dir).negate();
    _x.crossVectors(UP, _y).normalize();
    _z.crossVectors(_x, _y).normalize();
    shovel.quaternion.setFromRotationMatrix(_mat.makeBasis(_x, _y, _z));
    shovel.position.copy(_pR).addScaledVector(_dir, 0.93 * s);
  });

  useEffect(() => {
    const a = actions[clip];
    if (a) a.timeScale = timeScale;
  }, [actions, clip, timeScale]);

  const pieces: [string | null, string | undefined][] = [
    [top, outfit?.top?.color ?? "#5b8fd9"],
    [bottom, outfit?.bottom?.color ?? "#8a6a48"],
    [shoes, undefined],
  ];
  return (
    <>
      <primitive object={scene} />
      {pieces.map(([item, color]) =>
        item ? (
          // mỗi món tải riêng: đổi đồ chỉ chờ món đó, thân vẫn hiện
          <Suspense key={item} fallback={null}>
            <OutfitPiece body={scene} url={`${AV}/${face}/${item}.glb${AV_VER}`} color={color} />
          </Suspense>
        ) : null,
      )}
    </>
  );
}

/** Gắn 1 món đồ (file riêng, cùng cây xương) vào bộ xương đang chạy của thân theo tên xương; nhuộm material `*_mat`. */
function OutfitPiece({ body, url, color }: { body: THREE.Object3D; url: string; color?: string }) {
  const { scene } = useGLTF(url);
  const meshes = useMemo(() => {
    const out: THREE.SkinnedMesh[] = [];
    scene.traverse((o) => {
      const src = o as THREE.SkinnedMesh;
      if (!src.isSkinnedMesh) return;
      const m = src.clone();
      m.userData.parentName = src.parent?.name;
      m.material = (src.material as THREE.Material).clone();
      out.push(m);
    });
    return out;
  }, [scene]);

  useEffect(() => {
    const bones = new Map<string, THREE.Bone>();
    body.traverse((o) => void ((o as THREE.Bone).isBone && bones.set(o.name, o as THREE.Bone)));
    for (const m of meshes) {
      // cùng cha (Armature) với mesh thân nên hưởng chung scale/xoay; giữ bindMatrix gốc của file
      (body.getObjectByName(m.userData.parentName) ?? body).add(m);
      m.bind(new THREE.Skeleton(m.skeleton.bones.map((b) => bones.get(b.name) ?? b), m.skeleton.boneInverses), m.bindMatrix);
      m.castShadow = true;
      m.frustumCulled = false;
    }
    return () => meshes.forEach((m) => m.removeFromParent());
  }, [body, meshes]);

  useEffect(() => {
    if (!color) return;
    for (const m of meshes) {
      const mat = m.material as THREE.MeshStandardMaterial;
      if (/^(top|bottom)_mat/.test(mat.name)) mat.color.set(color);
    }
  }, [meshes, color]);
  return null;
}

// tải trước thân + đồ mặc định để lần đầu vào game không chờ từng món
for (const face of ["male", "female"] as const)
  for (const f of ["body", "top_tee", "bottom_short"]) useGLTF.preload(`${AV}/${face}/${f}.glb${AV_VER}`);
useGLTF.preload(`${AV}/hair_male_01.glb${AV_VER}`);
useGLTF.preload(`${AV}/hair_female_02.glb${AV_VER}`);
