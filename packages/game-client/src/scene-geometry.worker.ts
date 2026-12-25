import { packSkyline, type SkylineData } from "./hanoi/skyline";
import { streetGeometry } from "./hanoi/street-cache";
import { HANOI_MAP, planHanoiAmbientPaths } from "@avoria/game-config";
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

type SurfaceRequest = { kind: "surfaces"; textures: HanoiSurfaceKind[] };
type SidewalkRequest = { kind: "details"; candidates?: Parameters<typeof planStreetBenches>[0]; map?: HanoiMap };
type SidewalkResponse = { details: ReturnType<typeof buildCityDetailPlan> & { flags?: GeometryData; skyline: SkylineData; benches?: ReturnType<typeof planStreetBenches> } };
export type HanoiSurfaceResponse = { texture: HanoiSurfaceKind; pixels: ReturnType<typeof buildSurfacePixels> };
export type CityExtraSurfaceResponse = { district: ReturnType<typeof buildDistrictSurfacePixels>; weather: Uint8Array };

const worker = self as unknown as {
  onmessage: (event: MessageEvent<HanoiGeometryRequest | SurfaceRequest | SidewalkRequest>) => void;
  postMessage: (data: HanoiGeometryResponse | HanoiSurfaceResponse | CityExtraSurfaceResponse | SidewalkResponse, transfer: Transferable[]) => void;
};

worker.onmessage = ({ data }) => {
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
  if (data.kind !== "city") return;
  const { map = HANOI_MAP, detail, ambient } = data;
  const start = performance.now();
  const build = () => {
    const cameraFootprints: CameraFootprint[] = [];
    const parts = buildHanoiGeometryData(map, detail, cameraFootprints);
    return { parts, cameraFootprints };
  };
  const send = ({ parts, cameraFootprints, cacheHit }: ReturnType<typeof build> & { cacheHit?: boolean }) => {
    const buffers = new Set<Transferable>();
    for (const part of parts) {
      for (const { array } of geometryArrays(part)) buffers.add(array.buffer as ArrayBuffer);
    }
    worker.postMessage({ parts, cameraFootprints, cacheHit, buildMs: performance.now() - start }, [...buffers]);
    if (ambient) {
      worker.postMessage({ ambient: planHanoiAmbientPaths(map) }, []);
    }
  };
  if (data.diskCache && !data.map && detail === "street") {
    void streetGeometry(build).then(send).catch(error => {
      // Forward async errors to Worker.onerror on the main thread.
      setTimeout(() => { throw error; });
    });
  } else send(build());
};
