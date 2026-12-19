import { packSkyline, type SkylineData } from "./hanoi/skyline";
import { HANOI_MAP, planHanoiAmbientPaths } from "@avoria/game-config";
import { buildFarmGeometry, type FarmGeometryRequest, type FarmGeometryResponse } from "./farm/farm-geometry";
import { buildFlagGeometry, planFlags } from "./hanoi/street-flag-geometry";
import { geometryArrays, packGeometry, type GeometryData } from "./geometry-transfer";
import type { CameraFootprint } from "./hanoi/camera-footprints";
import {
  buildHanoiGeometryData,
  type HanoiGeometryRequest,
  type HanoiGeometryResponse,
} from "./hanoi/hanoi-geometry-data";
import { buildSurfacePixels, type HanoiSurfaceKind } from "./hanoi/hanoi-surfaces";
import { buildDistrictSurfacePixels } from "./hanoi/district-surfaces";
import { buildNhaOngWeatherPixels } from "./hanoi/nha-ong-weather";
import { planStreetBenches } from "./hanoi/hanoi-benches";
import { buildCityDetailPlan } from "./hanoi/city-detail-plan";
import type { HanoiMap } from "@avoria/game-config";
import { buildHangHanhData, hangHanhBuffers, type HangHanhData } from "./hanoi/hang-hanh/scene-data";

type SurfaceRequest = { kind: "surfaces"; textures: HanoiSurfaceKind[] };
type SidewalkRequest = { kind: "details"; candidates?: Parameters<typeof planStreetBenches>[0]; map?: HanoiMap };
type SidewalkResponse = { details: ReturnType<typeof buildCityDetailPlan> & { flags?: GeometryData; skyline: SkylineData; benches?: ReturnType<typeof planStreetBenches> } };
export type HanoiSurfaceResponse = { texture: HanoiSurfaceKind; pixels: ReturnType<typeof buildSurfacePixels> };
export type CityExtraSurfaceResponse = { district: ReturnType<typeof buildDistrictSurfacePixels>; weather: Uint8Array };

const worker = self as unknown as {
  onmessage: (event: MessageEvent<HanoiGeometryRequest | FarmGeometryRequest | SurfaceRequest | SidewalkRequest | { kind: "hang-hanh" }>) => void;
  postMessage: (data: HanoiGeometryResponse | FarmGeometryResponse | HanoiSurfaceResponse | CityExtraSurfaceResponse | SidewalkResponse | { hangHanh: HangHanhData }, transfer: Transferable[]) => void;
};

worker.onmessage = ({ data }) => {
  if (data.kind === "hang-hanh") {
    const hangHanh = buildHangHanhData();
    worker.postMessage({ hangHanh }, hangHanhBuffers(hangHanh));
    return;
  }
  if (data.kind === "details") {
    const details = buildCityDetailPlan(data.map);
    const benches = data.candidates && planStreetBenches(data.candidates, { trees: details.benchObstacles, sidewalk: details.sidewalk });
    const geometry = data.candidates && buildFlagGeometry(planFlags(data.map), true);
    const flags = geometry ? packGeometry(geometry) : undefined;
    const skyline = packSkyline(details.treeGroups);
    const buffers = Object.values(skyline).flatMap(geometryArrays).map(({ array }) => array.buffer as ArrayBuffer);
    if (flags) buffers.push(...geometryArrays(flags).map(({ array }) => array.buffer as ArrayBuffer));
    worker.postMessage({ details: { ...details, benches, flags, skyline } }, buffers);
    return;
  }
  if (data.kind === "surfaces") {
    for (const texture of data.textures) {
      const pixels = buildSurfacePixels(texture);
      worker.postMessage({ texture, pixels }, [pixels.color.buffer, pixels.normal.buffer, pixels.rough.buffer]);
    }
    const district = buildDistrictSurfacePixels();
    const weather = buildNhaOngWeatherPixels();
    worker.postMessage({ district, weather }, [...Object.values(district).map(pixels => pixels.buffer as ArrayBuffer), weather.buffer as ArrayBuffer]);
    return;
  }
  if (data.kind === "yard" || data.kind === "surroundings") {
    const result = buildFarmGeometry(data);
    const buffers = new Set(result.geos.flatMap(([, geometry]) => geometryArrays(geometry).map(({ array }) => array.buffer as ArrayBuffer)));
    worker.postMessage(result, [...buffers]);
    return;
  }
  if (data.kind !== "city") return;
  const { map = HANOI_MAP, detail, ambient } = data;
  const start = performance.now();
  const cameraFootprints: CameraFootprint[] = [];
  const parts = buildHanoiGeometryData(map, detail, cameraFootprints);
  const buffers = new Set<Transferable>();
  for (const part of parts) {
    for (const { array } of geometryArrays(part)) buffers.add(array.buffer as ArrayBuffer);
  }
  worker.postMessage({ parts, cameraFootprints, buildMs: performance.now() - start }, [...buffers]);
  if (ambient) {
    worker.postMessage({ ambient: planHanoiAmbientPaths(map) }, []);
  }
};
