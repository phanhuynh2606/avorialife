import { HANOI_MAP, planHanoiAmbientPaths, type HanoiAmbientPaths, type HanoiMap } from "@avoria/game-config";
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import type * as THREE from "three/webgpu";
import type { CameraFootprint } from "../hanoi/camera-footprints";
import type { Chunk } from "../hanoi/geometry-cells";
import {
  buildHanoiGeometryData,
  type HanoiDetail,
  type HanoiGeometryPart,
  type HanoiGeometryResponse,
  type HanoiMeshLayer,
} from "../hanoi/hanoi-geometry-data";
import { geometryArrays, restoreGeometry } from "../geometry-transfer";
import { useDispose } from "./use-dispose";

type Snapshot = {
  geometry: Partial<Record<HanoiMeshLayer, THREE.BufferGeometry>>;
  cells: Partial<Record<HanoiMeshLayer, Chunk[]>>;
  surfaces: Record<"roadsBy" | "sidewalksBy", { finish: string; geometry: THREE.BufferGeometry }[]>;
  ready: boolean;
  cameraFootprints: CameraFootprint[];
};

function addPart(snapshot: Snapshot, part: HanoiGeometryPart) {
  const mesh = restoreGeometry(part);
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

export function useHanoiGeometry(map: HanoiMap, detail: HanoiDetail, ambient: boolean, onReady?: () => void, onPartProgress?: (ratio: number) => void) {
  const reportProgress = useEffectEvent((ratio: number) => onPartProgress?.(ratio));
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
    let attaching: ReturnType<typeof setTimeout> | undefined;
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
      worker = new Worker(new URL("../scene-geometry.worker.js", import.meta.url), { type: "module" });
      worker.onmessage = (event: MessageEvent<HanoiGeometryResponse>) => {
        if (!active || !event.data) return;
        if ("ambient" in event.data) {
          setPaths({ owner: request, data: event.data.ambient });
          worker?.terminate();
          return;
        }
        if (!("parts" in event.data) || !Array.isArray(event.data.parts)) return;
        request.queue = event.data.parts;
        request.cameraFootprints = event.data.cameraFootprints;
        if (!ambient) worker?.terminate();
        performance.measure("hanoi-geometry-worker", { start, end: performance.now(), detail: { buildMs: event.data.buildMs, parts: request.queue.length } });
        // Khi chờ biên dịch, canvas có thể chưa vẽ. Tiếp tục gắn lưới theo lô ngoài vòng render.
        attaching = setTimeout(attach, 0);
      };
      worker.onerror = (event) => {
        event.preventDefault();
        fallback();
      };
      worker.onmessageerror = fallback;
      worker.postMessage({ kind: "city", map: map === HANOI_MAP ? undefined : map, detail, ambient });
    } catch {
      fallback();
    }
    return () => {
      active = false;
      clearTimeout(idle);
      clearTimeout(attaching);
      worker?.terminate();
    };

    function attach() {
      const { queue, next, snapshot: current } = request;
      const start = performance.now();
      const nextSnapshot = { geometry: { ...current.geometry }, cells: { ...current.cells }, surfaces: { ...current.surfaces }, ready: false, cameraFootprints: request.cameraFootprints };
      let bytes = 0;
      while (request.next < queue.length) {
        const part = queue[request.next]!;
        const size = geometryArrays(part).reduce((total, attr) => total + attr.array.byteLength, 0);
        if (request.next > next && bytes + size > 768 * 1024) break;
        addPart(nextSnapshot, part);
        request.next++;
        bytes += size;
        if (request.next - next === 12 || performance.now() - start >= 2) break;
      }
      request.slices++;
      reportProgress(queue.length ? request.next / queue.length : 1);
      request.maxSliceMs = Math.max(request.maxSliceMs, performance.now() - start);
      if (request.next === queue.length) {
        request.queue = [];
        request.next = 0;
        nextSnapshot.ready = true;
        performance.mark("hanoi-geometry-attached", { detail: { slices: request.slices, maxSliceMs: request.maxSliceMs } });
      }
      request.snapshot = nextSnapshot;
      publish({ owner: request, snapshot: nextSnapshot });
      if (!nextSnapshot.ready) attaching = setTimeout(attach, 8);
    }
  }, [map, detail, ambient, request]);

  useEffect(() => {
    if (snapshot.ready) onReady?.();
  }, [snapshot.ready, onReady]);

  return { ...snapshot, ambient: snapshot.ready && paths?.owner === request ? paths.data : undefined };
}
