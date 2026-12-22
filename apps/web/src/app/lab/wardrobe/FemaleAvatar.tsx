"use client";

import { useFrame } from "@react-three/fiber";
import { useAnimations, useGLTF } from "@react-three/drei";
import { useEffect, useLayoutEffect, useMemo } from "react";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import {
  bumpMap,
  float,
  frontFacing,
  mix,
  normalMap,
  select,
  texture,
  uniform,
  vec3,
} from "three/tsl";
import * as THREE from "three/webgpu";
import palettes from "@avoria/game-config/wardrobe-palettes.json";
import { retarget } from "./retarget";
import {
  FEMALE_HIDE,
  FEMALE_MORPHS,
  FEMALE_SLOTS,
  femaleLift,
  type Pose,
  type Slots,
} from "./wardrobe-female.generated";

const DIR = "/models/characters/wardrobe/nu/";
const MALE01 = "/models/characters/male_01.glb";
const ANIMS = "/models/characters/anims.glb?v=jog-20261210-2";
const asset = (name: string) => DIR + name + ".glb?v=20261222-2";
const pinned = Number(
  new URLSearchParams(window.location.search).get("t") ?? NaN,
);

export const FEMALE_WARDROBE = [
  {
    slot: "dress",
    label: "Đầm",
    initial: "dress-galaxy",
    options: { "dress-galaxy": "Đầm Ngân Hà", "": "Áo và quần rời" },
  },
  {
    slot: "hair",
    label: "Kiểu tóc",
    initial: "hair-bun",
    options: {
      "hair-bun": "Búi cao",
      "hair-waves": "Sóng dài",
      "hair-braids": "Tết bím",
      "hair-bob": "Bob",
      "hair-ponytail": "Đuôi ngựa",
      "hair-space-buns": "Hai búi",
      "hair-straight": "Thẳng dài",
      "hair-wolf": "Layer",
    },
  },
  {
    slot: "top",
    label: "Áo",
    initial: "cardigan",
    options: {
      tee: "Áo thun",
      polo: "Polo",
      "tee-base": "Thun trơn",
      blazer: "Blazer",
      bomber: "Bomber",
      cardigan: "Cardigan",
      "ao-dai-mai": "Áo dài Mai Xuân",
      sweatshirt: "Thể thao",
      hoodie: "Hoodie",
      "": "Bỏ áo",
    },
  },
  {
    slot: "bottom",
    label: "Quần, váy",
    initial: "skirt-pleated",
    options: {
      shorts: "Quần đùi",
      cargo: "Túi hộp",
      "skirt-pleated": "Váy xếp ly",
      "trousers-silk": "Quần lụa",
      joggers: "Jogger",
      trousers: "Quần tây",
      "": "Bỏ quần",
    },
  },
  {
    slot: "shoes",
    label: "Giày dép",
    initial: "shoes-stardust",
    options: {
      "shoes-stardust": "Hài Sao Mai",
      "shoes-celeste": "Guốc Dạ Tinh",
      runner: "Runner",
      sneakers: "Sneaker",
      oxford: "Oxford",
      sandals: "Dép quai ngang",
      flipflop: "Dép xỏ ngón",
      "": "Chân trần",
    },
  },
] as const;
export type FemaleOutfit = Record<
  (typeof FEMALE_WARDROBE)[number]["slot"],
  string
>;

interface Palette {
  id: string;
  name: string;
  colors: Record<string, string>;
}
export const PALETTES: Record<string, Palette[]> = palettes;

export function femaleOutfit(q: URLSearchParams) {
  return Object.fromEntries(
    FEMALE_WARDROBE.map(({ slot, initial, options }) => {
      const value = q.get(slot);
      return [
        slot,
        value !== null && Object.hasOwn(options, value) ? value : initial,
      ];
    }),
  ) as FemaleOutfit;
}

interface SlotDye {
  slot: string;
  gain: number;
}
interface LayerDye {
  layers: (string | null)[];
  colors: [number, number, number][];
  rough: [number, number];
  metal: number;
  glow: number;
}
type Paint = (colors: Record<string, string>) => void;
const isSkinned = (o: THREE.Object3D): o is THREE.SkinnedMesh =>
  (o as THREE.SkinnedMesh).isSkinnedMesh === true;

/** Tạo bản material riêng nhận được bộ màu; đổi màu chỉ cập nhật uniform nên không biên dịch lại shader. */
function dyeable(source: THREE.MeshStandardMaterial): {
  material: THREE.Material;
  paint?: Paint;
} {
  if (!source.userData.dye) return { material: source };
  const dye = JSON.parse(source.userData.dye as string) as SlotDye | LayerDye;
  if ("slot" in dye) {
    const material = source.clone();
    const original = source.color.clone();
    return {
      material,
      paint: (colors) => {
        const hex = colors[dye.slot];
        if (hex) material.color.set(hex).multiplyScalar(dye.gain);
        else material.color.copy(original);
      },
    };
  }
  const physical = source as THREE.MeshPhysicalMaterial;
  const material = new THREE.MeshPhysicalNodeMaterial();
  material.name = source.name;
  material.side = source.side;
  material.clearcoat = physical.clearcoat ?? 0;
  material.clearcoatRoughness = physical.clearcoatRoughness ?? 0;
  material.specularIntensity = physical.specularIntensity ?? 1;
  const tints = dye.colors.map((c) => uniform(new THREE.Color(...c)));
  const [base, fade, thread, pearl] = tints.map((t) => vec3(t.r, t.g, t.b));
  // Ảnh phân vùng: R chỉ thêu, G ngọc hoặc chỉ tơ, B chuyển sắc. Mặt lót không có thêu.
  const mask = texture(source.metalnessMap!);
  const front = select(frontFacing, float(1), float(0));
  const stitch = mask.r.mul(front);
  const bead = mask.g.mul(front);
  const cloth = mix(
    mix(mix(base!, fade!, mask.b), thread!, stitch),
    pearl!,
    bead,
  );
  material.colorNode = source.map ? cloth.mul(texture(source.map).rgb) : cloth;
  material.roughnessNode = mix(
    float(dye.rough[0]),
    float(dye.rough[1]),
    stitch,
  );
  material.metalnessNode = stitch.mul(dye.metal);
  material.emissiveNode = vec3(1, 0.93, 0.672).mul(bead).mul(dye.glow);
  material.normalNode = source.normalMap
    ? normalMap(
        texture(source.normalMap),
        vec3(source.normalScale.x, source.normalScale.y, 1).xy,
      )
    : bumpMap(mask.r, float(0.6));
  return {
    material,
    paint: (colors) =>
      dye.layers.forEach((slot, i) => {
        const hex = slot && colors[slot];
        if (hex) tints[i]!.value.set(hex);
        else tints[i]!.value.setRGB(...dye.colors[i]!);
      }),
  };
}

type Drive = (update: (pose: Pose, slots: Slots) => void) => () => void;

function drivers(mesh: THREE.SkinnedMesh, file: string) {
  const table = FEMALE_MORPHS[file] ?? {};
  return Object.entries(mesh.morphTargetDictionary ?? {}).map(
    ([name, index]) => {
      const value = table[name];
      if (!value) throw new Error(`Thiếu công thức cho ${file} · ${name}`);
      return (pose: Pose, slots: Slots) => {
        mesh.morphTargetInfluences![index] = Number(value(pose, slots));
      };
    },
  );
}

interface ItemProps {
  body: THREE.Object3D;
  file: string;
  colors: Record<string, string>;
  drive: Drive;
}

function Item({ body, file, colors, drive }: ItemProps) {
  const { scene } = useGLTF(asset(file), true);
  const { meshes, made } = useMemo(() => {
    const source = body.getObjectByProperty(
      "isSkinnedMesh",
      true,
    ) as THREE.SkinnedMesh;
    const meshes: THREE.SkinnedMesh[] = [];
    const made = new Map<THREE.Material, ReturnType<typeof dyeable>>();
    scene.traverse((o) => {
      if (!isSkinned(o)) return;
      if (
        o.skeleton.bones.some(
          (b, i) => b.name !== source.skeleton.bones[i]?.name,
        )
      )
        throw new Error("Sai thứ tự xương trong " + file);
      const original = o.material as THREE.MeshStandardMaterial;
      if (!made.has(original)) made.set(original, dyeable(original));
      const mesh = new THREE.SkinnedMesh(
        o.geometry,
        made.get(original)!.material,
      );
      mesh.morphTargetDictionary = o.morphTargetDictionary;
      mesh.name = file;
      mesh.bind(source.skeleton, o.bindMatrix);
      mesh.frustumCulled = false;
      meshes.push(mesh);
    });
    return { meshes, made };
  }, [body, scene, file]);
  useLayoutEffect(() => {
    for (const { paint } of made.values()) paint?.(colors);
  }, [made, colors]);
  useEffect(() => {
    const all = meshes.flatMap((mesh) => drivers(mesh, file));
    return drive((pose, slots) => all.forEach((update) => update(pose, slots)));
  }, [meshes, file, drive]);
  useEffect(
    () => () => {
      for (const [original, { material }] of made)
        if (material !== original) material.dispose();
    },
    [made],
  );
  return meshes.map((mesh, i) => (
    <primitive key={i} object={mesh} dispose={null} />
  ));
}

/** Đọc tư thế theo hệ trục Blender (Z hướng lên) để dùng nguyên công thức driver. */
function readPose(model: THREE.Object3D): Pose {
  const bones = new Map<
    string,
    { bone: THREE.Object3D; rest: THREE.Quaternion }
  >();
  model.traverse((o) => {
    if ((o as THREE.Bone).isBone)
      bones.set(o.name, { bone: o, rest: o.quaternion.clone().invert() });
  });
  const get = (name: string) => {
    const found = bones.get(name);
    if (!found) throw new Error("Thiếu xương " + name);
    return found;
  };
  const point = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const euler = new THREE.Euler();
  return {
    head(name, axis) {
      model.worldToLocal(get(name).bone.getWorldPosition(point));
      return axis === 0 ? point.x : axis === 1 ? -point.z : point.y;
    },
    rotX(name) {
      const { bone, rest } = get(name);
      return euler.setFromQuaternion(
        turn.copy(rest).multiply(bone.quaternion),
        "ZYX",
      ).x;
    },
  };
}

interface FemaleAvatarProps {
  outfit: FemaleOutfit;
  clip: string;
  colors?: Record<string, string>;
  hairDye: string;
}
const NO_COLORS: Record<string, string> = {};

export default function FemaleAvatar({
  outfit,
  clip,
  colors = NO_COLORS,
  hairDye,
}: FemaleAvatarProps) {
  const { scene } = useGLTF(asset("base-female"), true);
  const { animations } = useGLTF(ANIMS);
  const ref = useGLTF(MALE01, true).scene;
  const model = useMemo(() => clone(scene), [scene]);
  const pose = useMemo(() => readPose(model), [model]);
  // Lấy da trước khi đồ được gắn vào cùng cây xương.
  const skin = useMemo(() => {
    const found: THREE.SkinnedMesh[] = [];
    model.traverse((o) => {
      if (isSkinned(o)) found.push(o);
    });
    return found;
  }, [model]);
  const clips = useMemo(
    () => retarget(animations, model, ref),
    [animations, model, ref],
  );
  const { actions } = useAnimations(clips, model);
  useEffect(() => {
    const a = actions[clip];
    a?.reset().fadeIn(0.2).play();
    if (a && Number.isFinite(pinned)) {
      a.time = a.getClip().duration * THREE.MathUtils.clamp(pinned, 0, 1);
      a.paused = true;
    }
    return () => {
      a?.stop();
    };
  }, [actions, clip]);

  const { dress, top, bottom, shoes, hair } = outfit;
  const files = useMemo(
    () => [hair, shoes, ...(dress ? [dress] : [top, bottom])].filter(Boolean),
    [dress, top, bottom, shoes, hair],
  );
  const slots = useMemo<Slots>(
    () =>
      Object.assign(
        { "04 Áo": 0, "05 Quần": 0, "04 Đầm · Ngân Hà": 0, "06 Giày dép": 0 },
        ...files.map((file) => FEMALE_SLOTS[file]),
      ),
    [files],
  );
  const paints = useMemo(
    () => (hairDye ? { ...colors, "03 Màu tóc": hairDye } : colors),
    [colors, hairDye],
  );

  useLayoutEffect(() => {
    // Bỏ tam giác da nằm dưới đồ, như modifier Mask trong Blender (lưới đã cắt sẵn theo mép che).
    const hidden = FEMALE_HIDE.reduce(
      (bits, rule, i) => (rule(slots) ? bits | (1 << i) : bits),
      0,
    );
    const cuts: [THREE.SkinnedMesh, THREE.BufferGeometry][] = [];
    for (const o of skin) {
      const full = o.geometry;
      const flag = full.getAttribute("_hide");
      const index = full.index!;
      const kept: number[] = [];
      for (let i = 0; i < index.count; i += 3) {
        const tri = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
        if (tri.every((v) => !(Math.round(flag.getX(v)) & hidden)))
          kept.push(...tri);
      }
      const cut = new THREE.BufferGeometry();
      for (const [name, value] of Object.entries(full.attributes))
        if (name !== "_hide") cut.setAttribute(name, value);
      cut.morphAttributes = full.morphAttributes;
      cut.morphTargetsRelative = full.morphTargetsRelative;
      cut.setIndex(kept);
      o.geometry = cut;
      cuts.push([o, full]);
    }
    return () => {
      for (const [mesh, full] of cuts) {
        mesh.geometry.dispose();
        mesh.geometry = full;
      }
    };
  }, [skin, slots]);

  const updates = useMemo(() => new Set<Parameters<Drive>[0]>(), []);
  const drive = useMemo<Drive>(
    () => (update) => {
      updates.add(update);
      return () => {
        updates.delete(update);
      };
    },
    [updates],
  );
  useEffect(() => {
    const all = skin.flatMap((mesh) => drivers(mesh, "base-female"));
    return drive((p, s) => all.forEach((update) => update(p, s)));
  }, [skin, drive]);
  useFrame(() => {
    model.position.y = femaleLift(slots);
    model.updateMatrixWorld(true);
    for (const update of updates) update(pose, slots);
  });
  return (
    <primitive object={model} dispose={null}>
      {files.map((file) => (
        <Item
          key={file}
          body={model}
          file={file}
          colors={paints}
          drive={drive}
        />
      ))}
    </primitive>
  );
}
