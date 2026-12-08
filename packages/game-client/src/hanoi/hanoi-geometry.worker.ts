import { HANOI_MAP, planHanoiAmbientPaths } from "@avoria/game-config";
import type { CameraFootprint } from "./camera-footprints";
import {
  buildHanoiGeometryData,
  hanoiGeometryArrays,
  type HanoiGeometryRequest,
  type HanoiGeometryResponse,
} from "./hanoi-geometry-data";

const worker = self as unknown as {
  onmessage: (event: MessageEvent<HanoiGeometryRequest>) => void;
  postMessage: (data: HanoiGeometryResponse, transfer: Transferable[]) => void;
};

worker.onmessage = ({ data: { map = HANOI_MAP, detail, ambient } }) => {
  const start = performance.now();
  const cameraFootprints: CameraFootprint[] = [];
  const parts = buildHanoiGeometryData(map, detail, cameraFootprints);
  const buffers = new Set<Transferable>();
  for (const part of parts) {
    for (const { array } of hanoiGeometryArrays(part)) buffers.add(array.buffer as ArrayBuffer);
  }
  worker.postMessage({ parts, cameraFootprints, buildMs: performance.now() - start }, [...buffers]);
  if (ambient) {
    worker.postMessage({ ambient: planHanoiAmbientPaths(map) }, []);
  }
};
