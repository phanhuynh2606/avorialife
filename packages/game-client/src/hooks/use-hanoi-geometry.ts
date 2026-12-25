import { HANOI_OFFSET, planHanoiAmbientPaths, type HanoiAmbientPaths, type HanoiMap } from "@avoria/game-config";
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import type * as THREE from "three/webgpu";
import type { CameraFootprint } from "../hanoi/camera-footprints";
import type { Chunk } from "../hanoi/geometry-cells";
import {
  buildHanoiGeometryData,
  type HanoiDetail,
  type HanoiGeometryPart,
  type HanoiMeshLayer,
} from "../hanoi/hanoi-geometry-data";
import { geometryArrays, restoreGeometry } from "../geometry-transfer";
import { useDispose } from "./use-dispose";
import { usePlayerPos } from "./use-player-pos";
import { loadHanoiGeometry } from "../hanoi/geometry-resource";
import { schedulePreparation } from "../preparation-frame";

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

export function orderCityParts<T extends { layer: string; cell?: [number, number] }>(
  parts: readonly T[], player: { x: number; z: number },
) {
  const x = player.x - HANOI_OFFSET.x;
  const z = player.z - HANOI_OFFSET.y;
  const distance = ({ cell }: T) => cell ? (cell[0] - x) ** 2 + (cell[1] - z) ** 2 : -1;
  // Keep shared surfaces first and leave the worker cache in its original order.
  return [...parts].sort((a, b) => distance(a) - distance(b));
}

export function useHanoiGeometry(map: HanoiMap, detail: HanoiDetail, ambient: boolean, onReady?: () => void, onPartProgress?: (ratio: number) => void) {
  const player = usePlayerPos();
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
    let active = true;
    let idle: ReturnType<typeof setTimeout> | undefined;
    let cancelAttachment: (() => void) | undefined;
    const planAmbient = () => {
      if (ambient) idle = setTimeout(() => setPaths({ owner: request, data: planHanoiAmbientPaths(map) }), 0);
    };
    const fallback = () => {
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
      const lowMemory = !ambient || window.matchMedia("(pointer: coarse)").matches;
      const resource = loadHanoiGeometry(map, detail, ambient, lowMemory);
      void resource.promise.then(data => {
        if (!active) return;
        request.queue = orderCityParts(data.parts, player);
        request.cameraFootprints = data.cameraFootprints;
        if (data.ambient) setPaths({ owner: request, data: data.ambient });
        performance.measure("hanoi-geometry-worker", { start, end: performance.now(), detail: { cacheHit: data.cacheHit, buildMs: data.buildMs, parts: request.queue.length, bytes: data.bytes } });
        // Khi chờ biên dịch, canvas có thể chưa vẽ. Tiếp tục gắn lưới theo lô ngoài vòng render.
        cancelAttachment = schedulePreparation(attach, 0);
      }).catch(fallback);
    } catch {
      fallback();
    }
    return () => {
      active = false;
      clearTimeout(idle);
      cancelAttachment?.();
    };

    function attach() {
      const { queue, next, snapshot: current } = request;
      const start = performance.now();
      const nextSnapshot = { geometry: { ...current.geometry }, cells: { ...current.cells }, surfaces: { ...current.surfaces }, ready: false, cameraFootprints: request.cameraFootprints };
      let bytes = 0;
      const hidden = document.hidden;
      while (request.next < queue.length) {
        const part = queue[request.next]!;
        const size = geometryArrays(part).reduce((total, attr) => total + attr.array.byteLength, 0);
        if (!hidden && request.next > next && bytes + size > 8 * 1024 * 1024) break;
        addPart(nextSnapshot, part);
        request.next++;
        bytes += size;
        if (!hidden && (request.next - next === 28 || performance.now() - start >= 2)) break;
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
      if (!nextSnapshot.ready) cancelAttachment = schedulePreparation(attach, 8);
    }
  }, [map, detail, ambient, request, player]);

  useEffect(() => {
    if (snapshot.ready) onReady?.();
  }, [snapshot.ready, onReady]);

  return { ...snapshot, ambient: snapshot.ready && paths?.owner === request ? paths.data : undefined };
}
