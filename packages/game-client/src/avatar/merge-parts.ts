// Gộp các mảnh của một món để giảm lượt vẽ: phố đông người thì số lượt vẽ nặng hơn số tam giác.
import * as THREE from "three/webgpu";
import { attribute, vertexColor } from "three/tsl";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Skinned = THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
interface FlatRange {
  start: number;
  count: number;
  color: THREE.Color;
  /** Ô màu đổi được (tên trong bảng màu) và hệ số sáng của nó. */
  dye?: { slot: string; gain: number };
}
export interface FlatPart {
  geometry: THREE.BufferGeometry;
  ranges: FlatRange[];
  morphs?: Record<string, number>;
  bind: THREE.Matrix4;
  material: THREE.Material;
}

/** mergeGeometries bỏ quên cờ này, thiếu nó thì tóc có hình ép mũ co hết về gốc tọa độ. */
function merge(parts: THREE.BufferGeometry[]) {
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error("Không gộp được các mảnh trang phục");
  merged.morphTargetsRelative = parts[0]!.morphTargetsRelative;
  return merged;
}

const skinnedOf = (scene: THREE.Object3D) => scene.getObjectsByProperty("isSkinnedMesh", true) as Skinned[];
const morphKey = (mesh: Skinned) => Object.keys(mesh.morphTargetDictionary ?? {}).join();

const flatMaterials = new Map<THREE.Side, THREE.Material>();
/** Một vật liệu chung cho mọi mảnh màu trơn: màu, độ nhám và độ kim loại nằm trong từng đỉnh. */
function flatMaterial(side: THREE.Side) {
  let material = flatMaterials.get(side);
  if (!material) {
    const made = new THREE.MeshStandardNodeMaterial({ side });
    made.colorNode = vertexColor().rgb;
    made.roughnessNode = attribute<"vec2">("surface", "vec2").x;
    made.metalnessNode = attribute<"vec2">("surface", "vec2").y;
    flatMaterials.set(side, (material = made));
  }
  return material;
}

function dyeOf(material: THREE.MeshStandardMaterial) {
  return material.userData.dye ? (JSON.parse(material.userData.dye as string) as { slot?: string; gain?: number }) : undefined;
}

function isFlat(material: THREE.MeshStandardMaterial) {
  const { clearcoat = 0, transmission = 0 } = material as Partial<THREE.MeshPhysicalMaterial>;
  const dye = dyeOf(material);
  return !material.map && !material.normalMap && !material.metalnessMap && !material.roughnessMap && !material.transparent &&
    !material.alphaTest && !clearcoat && !transmission && !material.emissive.getHex() && (!dye || typeof dye.slot === "string");
}

function plain(source: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, size: number, index = false) {
  const out = index ? new Uint16Array(source.count * size) : new Float32Array(source.count * size);
  for (let i = 0; i < source.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = source.getComponent(i, k);
  return new THREE.BufferAttribute(out, size);
}

const flatCache = new WeakMap<THREE.Object3D, { flats: FlatPart[]; rest: Skinned[] }>();
/** Tách một món thành các mảnh màu trơn đã gộp và phần còn lại có ảnh hoặc vật liệu riêng. */
export function flatParts(scene: THREE.Object3D) {
  const cached = flatCache.get(scene);
  if (cached) return cached;
  const groups = new Map<string, Skinned[]>();
  const rest: Skinned[] = [];
  for (const mesh of skinnedOf(scene)) {
    if (!isFlat(mesh.material)) {
      rest.push(mesh);
      continue;
    }
    const key = mesh.material.side + morphKey(mesh);
    groups.set(key, [...(groups.get(key) ?? []), mesh]);
  }
  const flats = [...groups.values()].map((meshes): FlatPart => {
    const ranges: FlatRange[] = [];
    let start = 0;
    const parts = meshes.map(({ geometry: g, material }) => {
      const part = new THREE.BufferGeometry();
      const { position, normal, skinIndex, skinWeight, color } = g.attributes;
      const count = position!.count;
      part.setAttribute("position", plain(position!, 3));
      part.setAttribute("normal", plain(normal!, 3));
      part.setAttribute("skinIndex", plain(skinIndex!, 4, true));
      part.setAttribute("skinWeight", plain(skinWeight!, 4));
      part.setAttribute("color", color ? plain(color, 3) : new THREE.BufferAttribute(new Float32Array(count * 3).fill(1), 3));
      part.setAttribute("surface", new THREE.BufferAttribute(
        Float32Array.from({ length: count * 2 }, (_, i) => (i % 2 ? material.metalness : material.roughness)), 2));
      part.setIndex(Array.from(g.index!.array));
      for (const [name, targets] of Object.entries(g.morphAttributes))
        if (name === "position" || name === "normal") part.morphAttributes[name] = targets!.map((t) => plain(t, 3));
      part.morphTargetsRelative = g.morphTargetsRelative;
      ranges.push({ start, count, color: material.color.clone(), dye: dyeOf(material) as FlatRange["dye"] });
      start += count;
      return part;
    });
    return {
      geometry: merge(parts), ranges, morphs: meshes[0]!.morphTargetDictionary,
      bind: meshes[0]!.bindMatrix, material: flatMaterial(meshes[0]!.material.side),
    };
  });
  const result = { flats, rest };
  flatCache.set(scene, result);
  return result;
}

/** Bản màu riêng cho một người: chỉ chép màu đỉnh, phần còn lại dùng chung với mọi người. */
export function tintFlat({ geometry: source, ranges }: FlatPart) {
  const geometry = new THREE.BufferGeometry();
  for (const [name, value] of Object.entries(source.attributes)) geometry.setAttribute(name, value);
  const shade = source.getAttribute("color");
  const color = new THREE.BufferAttribute(new Float32Array(shade.count * 3), 3);
  geometry.setAttribute("color", color);
  geometry.setIndex(source.index);
  geometry.morphAttributes = source.morphAttributes;
  geometry.morphTargetsRelative = source.morphTargetsRelative;
  const tint = new THREE.Color();
  return {
    geometry,
    paint(colors: Record<string, string>) {
      for (const { start, count, color: base, dye } of ranges) {
        const hex = dye && colors[dye.slot];
        if (hex) tint.set(hex).multiplyScalar(dye.gain);
        else tint.copy(base);
        for (let i = start; i < start + count; i++)
          color.setXYZ(i, tint.r * shade.getX(i), tint.g * shade.getY(i), tint.b * shade.getZ(i));
      }
      color.needsUpdate = true;
    },
  };
}

const bodies = new WeakMap<THREE.Object3D, THREE.Object3D>();
/** Thân nam xuất ra 9 mảnh dùng chung 3 vật liệu: gộp theo vật liệu một lần cho cả game. */
export function mergedBody(scene: THREE.Object3D, copy: (scene: THREE.Object3D) => THREE.Object3D) {
  let body = bodies.get(scene);
  if (!body) {
    body = copy(scene);
    const groups = new Map<string, Skinned[]>();
    for (const mesh of skinnedOf(body)) {
      const key = mesh.material.uuid + morphKey(mesh);
      groups.set(key, [...(groups.get(key) ?? []), mesh]);
    }
    for (const [first, ...others] of groups.values()) {
      if (!others.length) continue;
      first!.geometry = merge([first!, ...others].map((mesh) => mesh.geometry));
      for (const mesh of others) mesh.removeFromParent();
    }
    bodies.set(scene, body);
  }
  return body;
}
