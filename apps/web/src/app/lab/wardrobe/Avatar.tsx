"use client";

import { useFrame } from "@react-three/fiber";
import { useAnimations, useGLTF } from "@react-three/drei";
import { useEffect, useLayoutEffect, useMemo } from "react";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import {
  bumpMap,
  float,
  frontFacing,
  luminance,
  mix,
  normalMap,
  select,
  texture,
  uniform,
  vec3,
  vertexColor,
} from "three/tsl";
import * as THREE from "three/webgpu";
import { slotsOf, type Catalog } from "@avoria/game-config/wardrobe";
import { relaxHands } from "./hands";
import { retarget } from "./retarget";
import type { Pose, Slots, WardrobeRules } from "@avoria/game-config/wardrobe";

const MALE01 = "/models/characters/male_01.glb";
const ANIMS = "/models/characters/anims.glb?v=jog-20261210-2";
const VERSION = ".glb?v=20261222-24";
const pinned = Number(
  new URLSearchParams(window.location.search).get("t") ?? NaN,
);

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
interface PhotoDye {
  photo: string[];
  gain: number[];
  rough?: number;
}
type Paint = (colors: Record<string, string>) => void;
const isSkinned = (o: THREE.Object3D): o is THREE.SkinnedMesh =>
  (o as THREE.SkinnedMesh).isSkinnedMesh === true;

function physicalOf(source: THREE.MeshStandardMaterial) {
  const from = source as THREE.MeshPhysicalMaterial;
  const material = new THREE.MeshPhysicalNodeMaterial();
  material.name = source.name;
  material.side = source.side;
  material.clearcoat = from.clearcoat ?? 0;
  material.clearcoatRoughness = from.clearcoatRoughness ?? 0;
  material.specularIntensity = from.specularIntensity ?? 1;
  if (from.specularColor) material.specularColor.copy(from.specularColor);
  return material;
}

/** Đồ có màu nằm sẵn trong ảnh: vùng nào được chọn màu thì nhuộm theo độ sáng của ảnh, hình in giữ nguyên. */
function photoDye(source: THREE.MeshStandardMaterial, dye: PhotoDye) {
  const material = physicalOf(source);
  const photo = texture(source.map!).rgb;
  const light = luminance(photo);
  const mask = source.metalnessMap && texture(source.metalnessMap);
  const zones = dye.photo.map((slot, i) => ({
    slot,
    tint: uniform(new THREE.Color()),
    on: uniform(0),
    area: mask ? [mask.r, mask.g, mask.b][i]! : float(1),
  }));
  let paint: THREE.Node<"vec3"> = vec3(photo);
  zones.forEach(({ tint, on, area }, i) => {
    const dyed = vec3(tint.r, tint.g, tint.b).mul(
      light.mul(dye.gain[i]!).clamp(0, 1.6),
    );
    paint = mix(paint, dyed, area.mul(on));
  });
  material.colorNode = source.vertexColors
    ? paint.mul(vertexColor().rgb)
    : paint;
  material.roughnessNode = float(dye.rough ?? source.roughness);
  // Có ảnh phân vùng thì ô kim loại chứa mặt nạ, không phải độ kim loại.
  material.metalnessNode = float(mask ? 0 : source.metalness);
  if (source.normalMap)
    material.normalNode = normalMap(
      texture(source.normalMap),
      vec3(source.normalScale.x, source.normalScale.y, 1).xy,
    );
  return {
    material,
    paint: (colors: Record<string, string>) => {
      for (const { slot, tint, on } of zones) {
        const hex = colors[slot];
        on.value = hex ? 1 : 0;
        if (hex) tint.value.set(hex);
      }
    },
  };
}

/** Tạo bản material riêng nhận được bộ màu; đổi màu chỉ cập nhật uniform nên không biên dịch lại shader. */
function dyeable(source: THREE.MeshStandardMaterial): {
  material: THREE.Material;
  paint?: Paint;
} {
  if (!source.userData.dye) return { material: source };
  const dye = JSON.parse(source.userData.dye as string) as
    SlotDye | LayerDye | PhotoDye;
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
  if ("photo" in dye) return photoDye(source, dye);
  const material = physicalOf(source);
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

function drivers(
  mesh: THREE.SkinnedMesh,
  file: string,
  morphs: WardrobeRules["morphs"],
) {
  const table = morphs[file] ?? {};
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
  catalog: Catalog;
  body: THREE.Object3D;
  file: string;
  colors: Record<string, string>;
  drive: Drive;
}

function Item({ catalog, body, file, colors, drive }: ItemProps) {
  const { scene } = useGLTF(catalog.dir + file + VERSION, true);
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
    const all = meshes.flatMap((mesh) =>
      drivers(mesh, file, catalog.rules.morphs),
    );
    return drive((pose, slots) => all.forEach((update) => update(pose, slots)));
  }, [meshes, file, drive, catalog]);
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
    get time() {
      return performance.now() / 1000;
    },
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

interface AvatarProps {
  catalog: Catalog;
  files: string[];
  clip: string;
  colors: Record<string, string>;
  close: boolean;
}

export default function Avatar({
  catalog,
  files,
  clip,
  colors,
  close,
}: AvatarProps) {
  const { scene } = useGLTF(catalog.dir + "base" + VERSION, true);
  const { animations } = useGLTF(ANIMS);
  const ref = useGLTF(MALE01, true).scene;
  const model = useMemo(() => {
    const copy = clone(scene);
    relaxHands(copy, ref);
    return copy;
  }, [scene, ref]);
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

  const slots = useMemo(() => slotsOf(catalog, files), [catalog, files]);

  useLayoutEffect(() => {
    // Bỏ tam giác da nằm dưới đồ, như modifier Mask trong Blender (lưới đã cắt sẵn theo mép che).
    const hidden = catalog.rules.hide.reduce(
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
      o.visible = kept.length > 0;
      cuts.push([o, full]);
    }
    return () => {
      for (const [mesh, full] of cuts) {
        mesh.geometry.dispose();
        mesh.geometry = full;
      }
    };
  }, [skin, slots, catalog]);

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
    const all = skin.flatMap((mesh) =>
      drivers(mesh, "base", catalog.rules.morphs),
    );
    return drive((p, s) => all.forEach((update) => update(p, s)));
  }, [skin, drive, catalog]);
  const head = useMemo(() => model.getObjectByName("mixamorigHead"), [model]);
  const center = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    model.position.set(0, catalog.rules.lift(slots), 0);
    if (close && head && clip !== "rest") {
      // Cận mặt khi đang diễn clip: giữ đầu đứng yên giữa khung.
      model.position.sub(head.getWorldPosition(center));
      model.position.y += 1.4;
    }
    model.updateMatrixWorld(true);
    for (const update of updates) update(pose, slots);
  });
  return (
    <primitive object={model} dispose={null}>
      {files.map((file) => (
        <Item
          key={file}
          catalog={catalog}
          body={model}
          file={file}
          colors={colors}
          drive={drive}
        />
      ))}
    </primitive>
  );
}
