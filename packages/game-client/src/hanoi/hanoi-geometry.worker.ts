import { HANOI_MAP } from "@avoria/game-config";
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

worker.onmessage = ({ data: { map, detail } }) => {
  const start = performance.now();
  const parts = buildHanoiGeometryData(map ?? HANOI_MAP, detail);
  const buffers = new Set<Transferable>();
  for (const part of parts) {
    for (const { array } of hanoiGeometryArrays(part)) buffers.add(array.buffer as ArrayBuffer);
  }
  worker.postMessage({ parts, buildMs: performance.now() - start }, [...buffers]);
};
