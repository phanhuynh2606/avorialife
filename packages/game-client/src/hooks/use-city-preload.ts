import { useEffect, useRef } from "react";
import { HANOI_MAP } from "@avoria/game-config";
import type { GameBridge } from "../bridge";
import { loadHanoiGeometry } from "../hanoi/geometry-resource";

export function canPreloadCity(fps: number, frameP95Ms: number) {
  return fps >= 30 && frameP95Ms <= 40;
}

/** Chỉ dựng dữ liệu worker khi vườn đã ổn định; dừng nếu tranh CPU với khung hình. */
export function useCityPreload(bridge: GameBridge, enabled: boolean) {
  const attempted = useRef(false);
  useEffect(() => {
    const { connection, deviceMemory } = navigator as Navigator & {
      connection?: { saveData?: boolean };
      deviceMemory?: number;
    };
    if (
      !enabled ||
      attempted.current ||
      connection?.saveData ||
      (deviceMemory !== undefined && deviceMemory < 8) ||
      typeof Worker === "undefined"
    )
      return;
    let baseline = 0;
    let samples = 0;
    let slow = 0;
    let idle: number | undefined;
    let resource: ReturnType<typeof loadHanoiGeometry> | undefined;
    const start = () => {
      idle = undefined;
      if (document.hidden) return;
      attempted.current = true;
      try {
        resource = loadHanoiGeometry(HANOI_MAP, "street", true, false, true);
        void resource.promise.then(
          ({ bytes, buildMs }) => {
            resource = undefined;
            performance.mark("hanoi-geometry-preloaded", {
              detail: { bytes, buildMs },
            });
          },
          () => {
            resource = undefined;
          },
        );
      } catch {
        // Normal city entry can still build without a worker.
      }
    };
    const unsubscribe = bridge.onEvent((event) => {
      if (event.type !== "fps" || document.hidden) return;
      if (resource) {
        slow = event.fps < baseline * 0.8 ? slow + 1 : 0;
        if (slow >= 2) resource.cancel();
        return;
      }
      if (attempted.current) return;
      if (!canPreloadCity(event.fps, event.frameP95Ms)) {
        samples = 0;
        if (idle !== undefined) cancelIdleCallback(idle);
        idle = undefined;
        return;
      }
      if (idle !== undefined) return;
      // The first FPS sample may still include the loading overlay.
      baseline = samples ? Math.min(baseline, event.fps) : event.fps;
      if (++samples < 3) return;
      if (typeof requestIdleCallback === "function")
        idle = requestIdleCallback(start);
      else start();
    });
    return () => {
      unsubscribe();
      if (idle !== undefined) cancelIdleCallback(idle);
    };
  }, [bridge, enabled]);
}
