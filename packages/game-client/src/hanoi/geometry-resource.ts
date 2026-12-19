import {
  HANOI_MAP,
  type HanoiAmbientPaths,
  type HanoiMap,
} from "@avoria/game-config";
import { geometryArrays } from "../geometry-transfer";
import type { HanoiDetail, HanoiGeometryResponse } from "./hanoi-geometry-data";

type Parts = Extract<HanoiGeometryResponse, { parts: unknown }>;
type Result = Parts & { ambient?: HanoiAmbientPaths; bytes: number };
type Entry = {
  map: HanoiMap;
  detail: HanoiDetail;
  ambient: boolean;
  demanded: boolean;
  stopExpiry?: () => void;
  promise: Promise<Result>;
  cancel: () => void;
};
let cached: Entry | undefined;
let idleYard: { worker: Worker; timer: ReturnType<typeof setTimeout> } | undefined;

// Vườn và phố dùng cùng module worker. Chỉ giữ một worker đã trả hết buffer trong lúc vào vườn.
export function keepYardWorkerForCity(worker: Worker) {
  if (cached || idleYard) {
    worker.terminate();
    return;
  }
  worker.onmessage = worker.onerror = worker.onmessageerror = null;
  const timer = setTimeout(() => {
    worker.terminate();
    idleYard = undefined;
  }, 30_000);
  idleYard = { worker, timer };
}

/** Một biến thể phố trong phiên; không giữ thêm bản sao các buffer đã chuyển từ worker. */
export function loadHanoiGeometry(
  map: HanoiMap,
  detail: HanoiDetail,
  ambient: boolean,
  lowMemory: boolean,
  speculative = false,
) {
  if (
    cached?.map === map &&
    cached.detail === detail &&
    cached.ambient === ambient
  ) {
    if (!speculative) {
      cached.demanded = true;
      cached.stopExpiry?.();
    }
    return cached;
  }
  const worker = idleYard?.worker ?? new Worker(
    new URL("../scene-geometry.worker.js", import.meta.url),
    { type: "module" },
  );
  if (idleYard) {
    clearTimeout(idleYard.timer);
    idleYard = undefined;
  }
  let rejectPending: (reason: Error) => void;
  const entry: Entry = {
    map,
    detail,
    ambient,
    demanded: !speculative,
    promise: new Promise<Result>((resolve, reject) => {
      rejectPending = reject;
      let parts: Parts | undefined;
      const finish = (paths?: HanoiAmbientPaths) => {
        if (!parts) return;
        const buffers = new Set(
          parts.parts.flatMap((part) =>
            geometryArrays(part).map((a) => a.array.buffer),
          ),
        );
        const bytes = [...buffers].reduce(
          (sum, buffer) => sum + buffer.byteLength,
          0,
        );
        if (bytes > (lowMemory ? 24 : 192) * 1024 ** 2 && cached === entry) {
          entry.stopExpiry?.();
          cached = undefined;
        }
        worker.terminate();
        resolve({ ...parts, ambient: paths, bytes });
      };
      worker.onmessage = ({ data }: MessageEvent<HanoiGeometryResponse>) => {
        if ("parts" in data) {
          parts = data;
          if (!ambient) finish();
        } else if ("ambient" in data) finish(data.ambient);
      };
      const fail = () => {
        entry.stopExpiry?.();
        if (cached === entry) cached = undefined;
        worker.terminate();
        reject(new Error("Không dựng được dữ liệu phố trong worker"));
      };
      worker.onerror = (event) => {
        event.preventDefault();
        fail();
      };
      worker.onmessageerror = fail;
    }),
    cancel() {
      if (entry.demanded) return;
      entry.stopExpiry?.();
      if (cached === entry) cached = undefined;
      worker.terminate();
      rejectPending(new Error("Dừng chuẩn bị phố khi máy bận"));
    },
  };
  // Map tùy chỉnh trong lab không được thay dữ liệu phố chính đang giữ.
  if (map === HANOI_MAP) cached = entry;
  try {
    worker.postMessage({
      kind: "city",
      map: map === HANOI_MAP ? undefined : map,
      detail,
      ambient,
    });
    if (speculative && typeof document !== "undefined") {
      const onVisibility = () => {
        if (document.hidden) entry.cancel();
      };
      const timer = setTimeout(entry.cancel, 10 * 60_000);
      document.addEventListener("visibilitychange", onVisibility);
      entry.stopExpiry = () => {
        clearTimeout(timer);
        document.removeEventListener("visibilitychange", onVisibility);
        delete entry.stopExpiry;
      };
    }
  } catch (error) {
    if (cached === entry) cached = undefined;
    worker.terminate();
    rejectPending!(error instanceof Error ? error : new Error(String(error)));
  }
  return entry;
}
