import type { HanoiAmbientPaths, HanoiMap } from "@avoria/game-config";
import { packGeometry, type GeometryData } from "../geometry-transfer";
import { buildHanoiMeshes } from "./build-hanoi-meshes";
import type { CameraFootprint } from "./camera-footprints";
import { splitByCell } from "./geometry-cells";
import { surfaceUV } from "./hanoi-surfaces";

export type HanoiDetail = "overview" | "street" | undefined;
type SurfaceLayer = "roadsBy" | "sidewalksBy";
export type HanoiMeshLayer = Exclude<keyof ReturnType<typeof buildHanoiMeshes>, SurfaceLayer>;
export type HanoiGeometryPart = GeometryData & (
  | { layer: HanoiMeshLayer; cell?: [number, number] }
  | { layer: SurfaceLayer; finish: string }
);
export type HanoiGeometryRequest = { kind: "city"; map?: HanoiMap; detail: HanoiDetail; ambient: boolean; diskCache?: boolean };
export type HanoiGeometryResponse =
  | { parts: HanoiGeometryPart[]; cameraFootprints: CameraFootprint[]; buildMs: number; cacheHit?: boolean }
  | { ambient: HanoiAmbientPaths };

const DETAIL_CELLS = new Set<HanoiMeshLayer>(["buildings", "contact", "windows", "litWindows", "frontages", "signs"]);
const STREET_CELLS = new Set<HanoiMeshLayer>(["curbs", "medianCurbs", "medianHedges"]);

export function buildHanoiGeometryData(map: HanoiMap, detail: HanoiDetail, cameraFootprints?: CameraFootprint[]): HanoiGeometryPart[] {
  const meshes = buildHanoiMeshes(map, detail === "overview", cameraFootprints);
  if (meshes.grass) surfaceUV(meshes.grass);
  const { roadsBy, sidewalksBy, ...geometry } = meshes;
  const parts: HanoiGeometryPart[] = [];
  // Gắn mặt đường trước nền đã khoét để tránh thấy khoảng trống khi nạp dần.
  for (const { geometry, finish } of roadsBy) parts.push({ ...packGeometry(geometry), layer: "roadsBy", finish });
  for (const layer of Object.keys(geometry) as HanoiMeshLayer[]) {
    const mesh = geometry[layer];
    if (!mesh) continue;
    if (DETAIL_CELLS.has(layer) || (detail === "street" && STREET_CELLS.has(layer))) {
      for (const { geometry, cx, cz } of splitByCell(mesh)) {
        parts.push({ ...packGeometry(geometry), layer, cell: [cx, cz] });
      }
      mesh.dispose();
    } else if (mesh.getAttribute("position").count) {
      parts.push({ ...packGeometry(mesh), layer });
    } else {
      mesh.dispose();
    }
  }
  for (const { geometry, finish } of sidewalksBy) parts.push({ ...packGeometry(geometry), layer: "sidewalksBy", finish });
  return parts;
}
