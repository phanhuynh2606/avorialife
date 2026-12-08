import { useFrame } from "@react-three/fiber";
import { HANOI_MAP, planHanoiAmbientPaths, type HanoiAmbientPaths, type HanoiMap } from "@avoria/game-config";
import { useEffect, useMemo, useState } from "react";
import type * as THREE from "three/webgpu";
import type { CameraFootprint } from "../hanoi/camera-footprints";
import type { Chunk } from "../hanoi/geometry-cells";
import {
  buildHanoiGeometryData,
  hanoiGeometryArrays,
  restoreHanoiGeometry,
  type HanoiDetail,
  type HanoiGeometryPart,
  type HanoiGeometryResponse,
  type HanoiMeshLayer,
} from "../hanoi/hanoi-geometry-data";
import { useDispose } from "./use-dispose";

type Snapshot = {
  geometry: Partial<Record<HanoiMeshLayer, THREE.BufferGeometry>>;
  cells: Partial<Record<HanoiMeshLayer, Chunk[]>>;
  surfaces: Record<"roadsBy" | "sidewalksBy", { finish: string; geometry: THREE.BufferGeometry }[]>;
  ready: boolean;
  cameraFootprints: CameraFootprint[];
};

function addPart(snapshot: Snapshot, part: HanoiGeometryPart) {
  const mesh = restoreHanoiGeometry(part);
  if ("finish" in part) {
    snapshot.surfaces[part.layer] = [...snapshot.surfaces[part.layer], { finish: part.finish, geometry: mesh }];
  } else if (part.cell) {
    const [cx, cz] = part.cell;
    snapshot.cells[part.layer] = [...(snapshot.cells[part.layer] ?? []), { cx, cz, geometry: mesh }];
  } else {
    snapshot.geometry[part.layer] = mesh;
  }
}

function synchronousSnapshot(map: HanoiMap, detail: HanoiDetail): Snapshot {
  const snapshot: Snapshot = { geometry: {}, cells: {}, surfaces: { roadsBy: [], sidewalksBy: [] }, ready: true, cameraFootprints: [] };
  for (const part of buildHanoiGeometryData(map, detail, snapshot.cameraFootprints)) addPart(snapshot, part);
  return snapshot;
}

export function useHanoiGeometry(map: HanoiMap, detail: HanoiDetail, ambient: boolean, onReady?: () => void) {
  const request = useMemo(() => ({
    snapshot: typeof Worker === "undefined"
      ? synchronousSnapshot(map, detail)
      : { geometry: {}, cells: {}, surfaces: { roadsBy: [], sidewalksBy: [] }, ready: false, cameraFootprints: [] } satisfies Snapshot,
    cameraFootprints: [] as CameraFootprint[],
    queue: [] as HanoiGeometryPart[],
    next: 0,
    slices: 0,
    maxSliceMs: 0,
  }), [map, detail, ambient]);
  const [published, publish] = useState({ owner: request, snapshot: request.snapshot });
  const [paths, setPaths] = useState<{ owner: typeof request; data: HanoiAmbientPaths }>();
  const snapshot = published.owner === request ? published.snapshot : request.snapshot;

  useDispose(request, ({ snapshot }) => {
    Object.values(snapshot.geometry).forEach((mesh) => mesh.dispose());
    Object.values(snapshot.cells).flat().forEach(({ geometry }) => geometry.dispose());
    Object.values(snapshot.surfaces).flat().forEach(({ geometry }) => geometry.dispose());
  });

  useEffect(() => {
    let worker: Worker | undefined;
    let active = true;
    let idle: ReturnType<typeof setTimeout> | undefined;
    const planAmbient = () => {
      if (ambient) idle = setTimeout(() => setPaths({ owner: request, data: planHanoiAmbientPaths(map) }), 0);
    };
    const fallback = () => {
      worker?.terminate();
      if (!active) return;
      if (!request.snapshot.ready && !request.queue.length) {
        request.snapshot = synchronousSnapshot(map, detail);
        publish({ owner: request, snapshot: request.snapshot });
        performance.mark("hanoi-geometry-fallback");
      }
      planAmbient();
    };
    const start = performance.now();
    if (request.snapshot.ready) planAmbient();
    else try {
      worker = new Worker(new URL("../hanoi/hanoi-geometry.worker.js", import.meta.url), { type: "module" });
      worker.onmessage = (event: MessageEvent<HanoiGeometryResponse>) => {
        if (!active) return;
        if ("ambient" in event.data) {
          setPaths({ owner: request, data: event.data.ambient });
          worker?.terminate();
          return;
        }
        request.queue = event.data.parts;
        request.cameraFootprints = event.data.cameraFootprints;
        if (!ambient) worker?.terminate();
        performance.measure("hanoi-geometry-worker", { start, end: performance.now(), detail: { buildMs: event.data.buildMs, parts: request.queue.length } });
      };
      worker.onerror = (event) => {
        event.preventDefault();
        fallback();
      };
      worker.onmessageerror = fallback;
      worker.postMessage({ map: map === HANOI_MAP ? undefined : map, detail, ambient });
    } catch {
      fallback();
    }
    return () => {
      active = false;
      clearTimeout(idle);
      worker?.terminate();
    };
  }, [map, detail, ambient, request]);

  useFrame((_, delta) => {
    const { queue, next, snapshot: current } = request;
    if (next === queue.length) return;
    const slow = delta > 0.025;
    const start = performance.now();
    const budget = slow ? 1 : 2;
    // Keep the next render's upload bounded as well as main-thread construction.
    const bytesPerFrame = (slow ? 256 : 768) * 1024;
    const nextSnapshot = { geometry: { ...current.geometry }, cells: { ...current.cells }, surfaces: { ...current.surfaces }, ready: false, cameraFootprints: request.cameraFootprints };
    let bytes = 0;
    do {
      const part = queue[request.next]!;
      const size = hanoiGeometryArrays(part).reduce((total, attr) => total + attr.array.byteLength, 0);
      if (request.next > next && bytes + size > bytesPerFrame) break;
      addPart(nextSnapshot, part);
      request.next++;
      bytes += size;
    } while (request.next < queue.length && request.next - next < (slow ? 4 : 12) && performance.now() - start < budget);
    request.slices++;
    request.maxSliceMs = Math.max(request.maxSliceMs, performance.now() - start);
    if (request.next === queue.length) {
      request.queue = [];
      request.next = 0;
      nextSnapshot.ready = true;
      performance.mark("hanoi-geometry-attached", { detail: { slices: request.slices, maxSliceMs: request.maxSliceMs } });
    }
    request.snapshot = nextSnapshot;
    publish({ owner: request, snapshot: nextSnapshot });
  });

  useEffect(() => {
    if (snapshot.ready) onReady?.();
  }, [snapshot.ready, onReady]);

  return { ...snapshot, ambient: snapshot.ready && paths?.owner === request ? paths.data : undefined };
}
