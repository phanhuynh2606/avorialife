// Nhân vật dựng bằng code (hướng A): khung xương đặt tên theo chuẩn Mixamo (Hips, Spine, LeftArm…) để sau này lấy
// động tác Mixamo (hướng C) chạy thẳng lên khung bằng AnimationMixer. Mỗi bộ phận thân + mỗi món đồ là mesh gắn cứng
// vào xương của nó → thay đồ = thay mesh trên xương, không cần skin weight. Đồ che vùng thân nào thì ẩn vùng đó
// (chống da xuyên qua áo). Tỉ lệ chibi ~4,5 đầu, cao 1,6 m.
import { useDispose } from "./hooks/use-dispose";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";

export type Appearance = { gender: "male" | "female"; skin: string; hair: "short" | "bob" | "long"; hairColor: string };
export type Outfit = {
  top: { style: "tee" | "tank" | "longsleeve" | "baba"; color: string };
  bottom: { style: "shorts" | "pants" | "skirt"; color: string };
  shoes: { style: "sandals" | "boots"; color: string };
  hat?: { style: "nonla" | "cap"; color: string };
};
export type CharacterAction = "idle" | "walk" | "run" | "wave" | "sit";

// Kích thước khung (m): đầu to kiểu chibi, chân ngắn
const S = {
  hipY: 0.66,
  hipW: 0.1,
  spine: 0.17,
  chest: 0.2,
  neck: 0.05,
  headR: 0.17,
  shoulderW: 0.16,
  upperArm: 0.21,
  foreArm: 0.19,
  thigh: 0.31,
  shin: 0.3,
};

type Bones = Record<string, THREE.Object3D>;
type Region = "torso" | "upperArm" | "foreArm" | "hand" | "thigh" | "shin" | "foot" | "head";

/** Khung xương tên Mixamo; trục mỗi xương chi hướng -Y (thõng xuống) để mesh đặt theo chiều dài xương. */
function makeSkeleton() {
  const b: Bones = {};
  const bone = (name: string, parent: THREE.Object3D | null, x: number, y: number, z = 0) => {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.set(x, y, z);
    parent?.add(o);
    b[name] = o;
    return o;
  };
  const hips = bone("Hips", null, 0, S.hipY);
  const spine = bone("Spine", hips, 0, 0.04);
  const chest = bone("Spine2", spine, 0, S.spine);
  const neck = bone("Neck", chest, 0, S.chest);
  bone("Head", neck, 0, S.neck);
  for (const [side, sx] of [["Left", 1], ["Right", -1]] as const) {
    const sh = bone(`${side}Arm`, chest, sx * S.shoulderW, S.chest - 0.03);
    const fa = bone(`${side}ForeArm`, sh, 0, -S.upperArm);
    bone(`${side}Hand`, fa, 0, -S.foreArm);
    const up = bone(`${side}UpLeg`, hips, sx * S.hipW, -0.03);
    const lg = bone(`${side}Leg`, up, 0, -S.thigh);
    bone(`${side}Foot`, lg, 0, -S.shin);
  }
  return { root: hips, b };
}

/** Đoạn chi thuôn (đầu trên tại gốc xương, kéo xuống -Y). */
const limb = (len: number, r0: number, r1: number) => new THREE.CylinderGeometry(r0, r1, len, 10, 1).translate(0, -len / 2, 0);
/** Khối tròn đầu hai đầu để khớp không lộ mép cắt. */
const capsule = (len: number, r: number) => new THREE.CapsuleGeometry(r, Math.max(0.001, len - 2 * r), 4, 10).translate(0, -len / 2, 0);

function mat(color: string, rough = 0.8) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough });
}

/** Thân trơn theo vùng; trả map vùng → mesh để đồ che vùng nào thì ẩn vùng đó. */
function buildBody(b: Bones, a: Appearance) {
  const skin = mat(a.skin, 0.7);
  const regions: Partial<Record<Region, THREE.Mesh[]>> = {};
  const put = (bone: string, region: Region, g: THREE.BufferGeometry, m: THREE.Material = skin) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = true;
    b[bone]!.add(mesh);
    (regions[region] ??= []).push(mesh);
    return mesh;
  };
  const female = a.gender === "female";
  // thân: hông → ngực, vai rộng hơn hông với nam, ngược lại với nữ
  put("Spine", "torso", new THREE.CylinderGeometry(female ? 0.12 : 0.13, female ? 0.13 : 0.12, S.spine + 0.06, 12).translate(0, S.spine / 2 - 0.01, 0));
  put("Spine2", "torso", new THREE.CylinderGeometry(female ? 0.12 : 0.145, female ? 0.12 : 0.13, S.chest, 12).translate(0, S.chest / 2, 0).scale(1, 1, 0.78));
  put("Hips", "torso", new THREE.SphereGeometry(0.13, 12, 8).scale(1, 0.7, 0.8));
  put("Neck", "head", limb(S.neck + 0.02, 0.045, 0.05).translate(0, S.neck + 0.02, 0));
  // đầu: hơi dẹt ngang, cằm thon
  put("Head", "head", new THREE.SphereGeometry(S.headR, 20, 16).scale(1, 1.05, 0.95).translate(0, S.headR * 0.95, 0));
  for (const side of ["Left", "Right"]) {
    put(`${side}Arm`, "upperArm", capsule(S.upperArm + 0.03, 0.045));
    put(`${side}ForeArm`, "foreArm", capsule(S.foreArm + 0.02, 0.038));
    put(`${side}Hand`, "hand", new THREE.SphereGeometry(0.045, 10, 8).scale(0.9, 1.2, 0.7).translate(0, -0.04, 0));
    put(`${side}UpLeg`, "thigh", capsule(S.thigh + 0.04, 0.065));
    put(`${side}Leg`, "shin", capsule(S.shin + 0.02, 0.05));
    put(`${side}Foot`, "foot", new THREE.CapsuleGeometry(0.045, 0.1, 4, 8).rotateX(Math.PI / 2).translate(0, 0.03, 0.04));
  }
  // mặt: mắt to đen có đốm sáng, má hồng, miệng nhỏ (mặt trước +Z)
  const eye = mat("#2a1c18", 0.3);
  const shine = new THREE.MeshBasicMaterial({ color: "#ffffff" });
  for (const sx of [-1, 1]) {
    const e = put("Head", "head", new THREE.SphereGeometry(0.028, 10, 8).scale(0.85, 1.15, 0.5), eye);
    e.position.set(sx * 0.062, S.headR * 0.88, S.headR * 0.9);
    const s = put("Head", "head", new THREE.SphereGeometry(0.008, 6, 4), shine);
    s.position.set(sx * 0.062 + 0.008, S.headR * 0.93, S.headR * 0.93);
    const blush = put("Head", "head", new THREE.CircleGeometry(0.022, 10), new THREE.MeshBasicMaterial({ color: "#f2a0a0", transparent: true, opacity: 0.55 }));
    blush.position.set(sx * 0.095, S.headR * 0.68, S.headR * 0.86);
    blush.rotation.y = sx * 0.5;
  }
  const mouth = put("Head", "head", new THREE.TorusGeometry(0.014, 0.004, 4, 8, Math.PI), mat("#8a3a32"));
  mouth.position.set(0, S.headR * 0.62, S.headR * 0.93);
  mouth.rotation.z = Math.PI;
  // tóc: chỏm phủ đỉnh + gáy; bob/long thêm phần rủ hai bên và sau
  const hair = mat(a.hairColor, 0.6);
  const cap = put("Head", "head", new THREE.SphereGeometry(S.headR * 1.07, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
  cap.position.y = S.headR * 0.98;
  cap.rotation.x = -0.25;
  if (a.hair !== "short") {
    const len = a.hair === "long" ? 0.34 : 0.17;
    const back = put("Head", "head", new THREE.CylinderGeometry(S.headR * 1.02, S.headR * 1.1, len, 16, 1, true, Math.PI * 0.6, Math.PI * 0.8), hair);
    back.position.set(0, S.headR * 0.95 - len / 2 + 0.05, -0.01);
    (back.material as THREE.Material).side = THREE.DoubleSide;
  }
  return regions;
}

/** Đồ mặc: vỏ ôm ngoài vùng thân (bán kính lớn hơn thân ~1,5 cm), gắn cùng xương; trả các vùng thân bị che. */
function buildOutfit(b: Bones, o: Outfit, female: boolean) {
  const meshes: THREE.Mesh[] = [];
  const hides = new Set<Region>();
  const put = (bone: string, g: THREE.BufferGeometry, m: THREE.Material) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = true;
    b[bone]!.add(mesh);
    meshes.push(mesh);
  };
  // Áo
  const top = mat(o.top.color);
  const chestR = female ? 0.135 : 0.16;
  put("Spine", new THREE.CylinderGeometry(chestR - 0.01, 0.145, S.spine + 0.09, 14).translate(0, S.spine / 2 - 0.02, 0).scale(1, 1, 0.82), top);
  put("Spine2", new THREE.CylinderGeometry(chestR - 0.005, chestR, S.chest + 0.02, 14).translate(0, S.chest / 2, 0).scale(1, 1, 0.8), top);
  hides.add("torso");
  const sleeve = o.top.style === "tank" ? 0 : o.top.style === "tee" ? 0.11 : 1;
  for (const side of ["Left", "Right"]) {
    if (sleeve > 0) put(`${side}Arm`, sleeve < 1 ? limb(0.11, 0.06, 0.056) : limb(S.upperArm + 0.01, 0.06, 0.05), top);
    if (sleeve === 1) {
      put(`${side}ForeArm`, limb(S.foreArm - 0.02, 0.05, 0.046), top);
      hides.add("upperArm");
      hides.add("foreArm");
    }
  }
  if (o.top.style === "baba") {
    // áo bà ba: vạt dài phủ hông + hàng khuy
    put("Hips", new THREE.CylinderGeometry(0.15, 0.17, 0.16, 14).translate(0, -0.03, 0).scale(1, 1, 0.82), top);
    for (let i = 0; i < 4; i++) {
      const k = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 4), mat("#f2efe6"));
      k.position.set(0.02, S.chest - 0.03 - i * 0.07, chestR * 0.8);
      b["Spine2"]!.add(k);
    }
  }
  // Quần / váy
  const bot = mat(o.bottom.color);
  put("Hips", new THREE.SphereGeometry(0.145, 14, 8).scale(1, 0.72, 0.84), bot);
  if (o.bottom.style === "skirt") {
    put("Hips", new THREE.CylinderGeometry(0.15, 0.22, 0.3, 16, 1, true).translate(0, -0.13, 0), bot);
  } else {
    const long = o.bottom.style === "pants";
    for (const side of ["Left", "Right"]) {
      put(`${side}UpLeg`, limb(S.thigh + (long ? 0.02 : -0.08), 0.082, long ? 0.066 : 0.072), bot);
      if (long) put(`${side}Leg`, limb(S.shin - 0.03, 0.064, 0.058), bot);
    }
    // quần đùi ngắn hơn đùi: không ẩn đùi, kẻo lộ khe ở gối
    if (long) {
      hides.add("thigh");
      hides.add("shin");
    }
  }
  // Giày dép
  const shoe = mat(o.shoes.color, 0.6);
  for (const side of ["Left", "Right"]) {
    if (o.shoes.style === "boots") {
      put(`${side}Leg`, limb(0.16, 0.058, 0.056).translate(0, -S.shin + 0.16, 0), shoe);
      put(`${side}Foot`, new THREE.CapsuleGeometry(0.055, 0.11, 4, 8).rotateX(Math.PI / 2).translate(0, 0.035, 0.04), shoe);
      hides.add("foot");
    } else {
      put(`${side}Foot`, new THREE.BoxGeometry(0.1, 0.02, 0.21).translate(0, -0.01, 0.04), shoe);
    }
  }
  // Mũ
  if (o.hat) {
    const hm = mat(o.hat.color, 0.7);
    if (o.hat.style === "nonla") put("Head", new THREE.ConeGeometry(0.34, 0.2, 24, 1, true).translate(0, S.headR * 1.85, 0), hm);
    else {
      put("Head", new THREE.SphereGeometry(S.headR * 1.1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, S.headR * 1.15, 0), hm);
      put("Head", new THREE.CylinderGeometry(0.1, 0.1, 0.012, 12, 1, false, -Math.PI / 2, Math.PI).translate(0, S.headR * 1.2, S.headR * 0.95), hm);
    }
  }
  return { meshes, hides };
}

/**
 * Nhân vật: dựng khung + thân + đồ theo props; động tác thủ tục (đứng thở / đi) cho tới khi có clip Mixamo.
 * `speed` m/s: tốc độ đi để bước chân khớp quãng đường (không trượt chân).
 */
export function Character({
  appearance,
  outfit,
  action = "idle",
  speed = 1.5,
  position,
  rotationY = 0,
  isVisible,
}: {
  appearance: Appearance;
  outfit: Outfit;
  action?: CharacterAction;
  speed?: number;
  position?: [number, number, number];
  rotationY?: number;
  isVisible?: () => boolean;
}) {
  const rig = useMemo(() => {
    const { root, b } = makeSkeleton();
    const regions = buildBody(b, appearance);
    const { hides } = buildOutfit(b, outfit, appearance.gender === "female");
    for (const r of hides) for (const m of regions[r] ?? []) m.visible = false;
    return { root, b };
  }, [appearance, outfit]);
  // Đổi ngoại hình/đồ là dựng lại cả khung: giải phóng geometry + material cũ, kẻo rò bộ nhớ GPU
  useDispose(rig, () =>
      rig.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose());
      }));
  const t = useRef(0);
  useFrame((_, dt) => {
    if (isVisible && !isVisible()) return;
    const { b } = rig;
    t.current += dt;
    const run = action === "run";
    const walk = action === "walk" || run;
    // 1 chu kỳ = 2 bước; sải ~0,55 m/bước khi đi, ~0,8 m khi chạy → tần số theo tốc độ
    const w = walk ? (speed / (run ? 1.6 : 1.1)) * Math.PI * 2 : 0;
    const ph = t.current * w;
    const swing = run ? 0.85 : walk ? 0.55 : 0;
    const L = Math.sin(ph) * swing;
    b.LeftUpLeg!.rotation.x = -L;
    b.RightUpLeg!.rotation.x = L;
    // chạy: gối gập sâu khi đưa chân ra sau
    const knee = run ? 1.5 : 0.8;
    b.LeftLeg!.rotation.x = walk ? Math.max(0, Math.sin(ph - 1.2)) * knee : 0;
    b.RightLeg!.rotation.x = walk ? Math.max(0, Math.sin(ph + Math.PI - 1.2)) * knee : 0;
    // tay đánh ngược chân, khuỷu hơi gập (chạy gập ~90°); đứng thì thõng sát người
    b.LeftArm!.rotation.set(L * (run ? 1.1 : 0.8), 0, 0.12);
    b.RightArm!.rotation.set(-L * (run ? 1.1 : 0.8), 0, -0.12);
    b.LeftForeArm!.rotation.x = (run ? -1.3 : -0.25) - (walk ? Math.max(0, L) * 0.4 : 0);
    b.RightForeArm!.rotation.x = (run ? -1.3 : -0.25) - (walk ? Math.max(0, -L) * 0.4 : 0);
    // nhún: thấp nhất lúc 2 chân dang (chạy nảy mạnh hơn), thở nhẹ khi đứng
    b.Hips!.position.y = S.hipY + (walk ? -Math.abs(Math.cos(ph)) * (run ? 0.06 : 0.025) + (run ? 0.03 : 0.012) : Math.sin(t.current * 2) * 0.004);
    b.Spine!.rotation.x = run ? -0.18 : 0; // chạy ngả người về trước
    b.Spine2!.rotation.y = walk ? -L * 0.15 : 0;
    b.Head!.rotation.y = walk ? L * 0.08 : Math.sin(t.current * 0.6) * 0.06;
    if (action === "sit") {
      // ngồi xe: đùi gập ngang ra trước, cẳng chân thõng xuống, hai tay vươn tới tay lái
      b.LeftUpLeg!.rotation.x = b.RightUpLeg!.rotation.x = -1.45;
      b.LeftLeg!.rotation.x = b.RightLeg!.rotation.x = 1.35;
      b.LeftArm!.rotation.set(-1.15, 0, 0.18);
      b.RightArm!.rotation.set(-1.15, 0, -0.18);
      b.LeftForeArm!.rotation.x = b.RightForeArm!.rotation.x = -0.35;
      b.Spine!.rotation.x = 0.12;
      b.Hips!.position.y = S.hipY;
    }
    if (action === "wave") {
      b.RightArm!.rotation.set(-0.25, 0, -2.5);
      b.RightForeArm!.rotation.set(-0.3, 0, Math.sin(t.current * 9) * 0.35);
    } else {
      b.RightForeArm!.rotation.z = 0;
    }
  });
  return (
    <group position={position} rotation-y={rotationY}>
      <primitive object={rig.root} />
    </group>
  );
}

/** Bộ đồ mẫu để thử thay đồ (sau chuyển danh mục vào game-config). */
export const SAMPLE_LOOKS: { appearance: Appearance; outfit: Outfit }[] = [
  {
    appearance: { gender: "male", skin: "#f1c7a5", hair: "short", hairColor: "#2a211d" },
    outfit: { top: { style: "tee", color: "#f4f1ea" }, bottom: { style: "shorts", color: "#8a6a48" }, shoes: { style: "sandals", color: "#3f6fa8" } },
  },
  {
    appearance: { gender: "male", skin: "#f1c7a5", hair: "short", hairColor: "#2a211d" },
    outfit: { top: { style: "baba", color: "#3b5f8a" }, bottom: { style: "pants", color: "#2d2a28" }, shoes: { style: "sandals", color: "#6b4a2c" }, hat: { style: "nonla", color: "#e8d6a0" } },
  },
  {
    appearance: { gender: "female", skin: "#f3cdb0", hair: "long", hairColor: "#3a2a22" },
    outfit: { top: { style: "longsleeve", color: "#e98a8a" }, bottom: { style: "skirt", color: "#f2e2b8" }, shoes: { style: "boots", color: "#7a4a2a" }, hat: { style: "cap", color: "#5f9a35" } },
  },
];
