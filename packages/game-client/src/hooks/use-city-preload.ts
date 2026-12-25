import { useEffect, useRef } from "react";
import { HANOI_MAP } from "@avoria/game-config";
import type { GameBridge } from "../bridge";
import { loadHanoiGeometry } from "../hanoi/geometry-resource";

/** Vườn chậm thường do card đồ họa, còn worker chỉ cần nhân CPU trống; máy yếu lại là máy chờ ra phố lâu nhất. Vườn tụt 20% thì phần dưới tự dừng. */
export function canPreloadCity(fps: number, cores: number) {
  return fps >= 12 && cores >= 4;
}

/** Chỉ dựng dữ liệu worker khi vườn đã ổn định; dừng nếu tranh CPU với khung hình. */
export function useCityPreload(bridge: GameBridge, enabled: boolean) {
  // Vào nhà ngó một lát cũng làm nhịp vườn đổi và dừng việc dựng, nên cho thử lại vài lần.
  const triesLeft = useRef(3);
  useEffect(() => {
    const { connection, deviceMemory } = navigator as Navigator & {
      connection?: { saveData?: boolean };
      deviceMemory?: number;
    };
    if (
      !enabled ||
      !triesLeft.current ||
      connection?.saveData ||
      (deviceMemory !== undefined && deviceMemory < 8) ||
      typeof Worker === "undefined"
    )
      return;
    let baseline = 0;
    let samples = 0;
    let slow = 0;
    let resource: ReturnType<typeof loadHanoiGeometry> | undefined;
    const start = () => {
      triesLeft.current--;
      try {
        resource = loadHanoiGeometry(HANOI_MAP, "street", true, false, true);
        void resource.promise.then(
          ({ bytes, buildMs, cacheHit }) => {
            resource = undefined;
            triesLeft.current = 0;
            performance.mark("hanoi-geometry-preloaded", {
              detail: { bytes, buildMs, cacheHit },
            });
          },
          () => {
            resource = undefined;
            samples = slow = 0;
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
      if (!triesLeft.current) return;
      if (!canPreloadCity(event.fps, navigator.hardwareConcurrency)) {
        samples = 0;
        return;
      }
      // The first FPS sample may still include the loading overlay.
      baseline = samples ? Math.min(baseline, event.fps) : event.fps;
      // Không chờ requestIdleCallback: vườn vẽ liên tục nên lúc rảnh không bao giờ tới; phần dựng đã nằm ở worker.
      if (++samples >= (navigator.hardwareConcurrency >= 8 ? 2 : 3)) start();
    });
    return unsubscribe;
  }, [bridge, enabled]);
}
