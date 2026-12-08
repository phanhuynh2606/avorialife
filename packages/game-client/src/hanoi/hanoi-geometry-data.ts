import type { HanoiAmbientPaths, HanoiMap } from "@avoria/game-config";
import * as THREE from "three/webgpu";
import { buildHanoiMeshes } from "./build-hanoi-meshes";
import type { CameraFootprint } from "./camera-footprints";
import { splitByCell } from "./geometry-cells";
import { surfaceUV } from "./hanoi-surfaces";

export type HanoiDetail = "overview" | "street" | undefined;
type SurfaceLayer = "roadsBy" | "sidewalksBy";
export type HanoiMeshLayer = Exclude<keyof ReturnType<typeof buildHanoiMeshes>, SurfaceLayer>;
type AttributeData = Pick<THREE.BufferAttribute, "array" | "itemSize" | "normalized">;
type GeometryData = {
  attributes: Record<string, AttributeData>;
  index?: AttributeData;
  sphere: [number, number, number, number];
  groups: THREE.BufferGeometry["groups"];
};
export type HanoiGeometryPart = GeometryData & (
  | { layer: HanoiMeshLayer; cell?: [number, number] }
  | { layer: SurfaceLayer; finish: string }
);
export type HanoiGeometryRequest = { map?: HanoiMap; detail: HanoiDetail; ambient: boolean };
export type HanoiGeometryResponse =
  | { parts: HanoiGeometryPart[]; cameraFootprints: CameraFootprint[]; buildMs: number }
  | { ambient: HanoiAmbientPaths };

const DETAIL_CELLS = new Set<HanoiMeshLayer>(["buildings", "contact", "windows", "litWindows", "frontages", "signs"]);
const STREET_CELLS = new Set<HanoiMeshLayer>(["curbs", "medianCurbs", "medianHedges"]);

function attribute({ array, itemSize, normalized }: THREE.BufferAttribute): AttributeData {
  return { array, itemSize, normalized };
}

function pack(geometry: THREE.BufferGeometry): GeometryData {
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  const { center, radius } = geometry.boundingSphere!;
  const data: GeometryData = {
    attributes: Object.fromEntries(
      Object.entries(geometry.attributes).map(([name, attr]) => [name, attribute(attr as THREE.BufferAttribute)]),
    ),
    index: geometry.index ? attribute(geometry.index) : undefined,
    sphere: [center.x, center.y, center.z, radius],
    groups: geometry.groups,
  };
  geometry.dispose();
  return data;
}

export function buildHanoiGeometryData(map: HanoiMap, detail: HanoiDetail, cameraFootprints?: CameraFootprint[]): HanoiGeometryPart[] {
  const meshes = buildHanoiMeshes(map, detail === "overview", cameraFootprints);
  if (meshes.grass) surfaceUV(meshes.grass);
  const { roadsBy, sidewalksBy, ...geometry } = meshes;
  const parts: HanoiGeometryPart[] = [];
  // Gắn mặt đường trước nền đã khoét để tránh thấy khoảng trống khi nạp dần.
  for (const { geometry, finish } of roadsBy) parts.push({ ...pack(geometry), layer: "roadsBy", finish });
  for (const layer of Object.keys(geometry) as HanoiMeshLayer[]) {
    const mesh = geometry[layer];
    if (!mesh) continue;
    if (DETAIL_CELLS.has(layer) || (detail === "street" && STREET_CELLS.has(layer))) {
      for (const { geometry, cx, cz } of splitByCell(mesh)) {
        parts.push({ ...pack(geometry), layer, cell: [cx, cz] });
      }
      mesh.dispose();
    } else if (mesh.getAttribute("position").count) {
      parts.push({ ...pack(mesh), layer });
    } else {
      mesh.dispose();
    }
  }
  for (const { geometry, finish } of sidewalksBy) parts.push({ ...pack(geometry), layer: "sidewalksBy", finish });
  return parts;
}

export function hanoiGeometryArrays(part: HanoiGeometryPart) {
  return part.index ? [...Object.values(part.attributes), part.index] : Object.values(part.attributes);
}

export function restoreHanoiGeometry(part: HanoiGeometryPart) {
  const geometry = new THREE.BufferGeometry();
  for (const [name, { array, itemSize, normalized }] of Object.entries(part.attributes)) {
    geometry.setAttribute(name, new THREE.BufferAttribute(array, itemSize, normalized));
  }
  if (part.index) geometry.setIndex(new THREE.BufferAttribute(part.index.array, 1));
  const [x, y, z, radius] = part.sphere;
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, y, z), radius);
  geometry.groups = part.groups;
  return geometry;
}
