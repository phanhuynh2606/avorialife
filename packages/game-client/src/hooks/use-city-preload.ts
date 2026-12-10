import { useEffect, useRef } from "react";
import { HANOI_MAP } from "@avoria/game-config";
import type { GameBridge } from "../bridge";
import { loadHanoiGeometry } from "../hanoi/geometry-resource";

/** Chỉ dựng dữ liệu worker khi vườn đã ổn định; dừng nếu tranh CPU với khung hình. */
export function useCityPreload(bridge: GameBridge, enabled: boolean) {
  const attempted = useRef(false);
  useEffect(() => {
    const connection = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection;
    if (
      !enabled ||
      attempted.current ||
      connection?.saveData ||
      typeof Worker === "undefined"
    )
      return;
    let stable = 0;
    let baseline = 0;
    let resource: ReturnType<typeof loadHanoiGeometry> | undefined;
    const unsubscribe = bridge.onEvent((event) => {
      if (event.type !== "fps" || document.hidden) return;
      if (resource) {
        if (event.fps < baseline * 0.8) {
          resource.cancel();
          performance.mark("hanoi-preload-cancelled", {
            detail: { baseline, fps: event.fps },
          });
          resource = undefined;
        }
        return;
      }
      if (attempted.current) return;
      if (event.fps < 30 || event.frameP95Ms > 40) {
        stable = 0;
        return;
      }
      baseline = stable ? Math.min(baseline, event.fps) : event.fps;
      if (++stable < 3) return;
      attempted.current = true;
      try {
        resource = loadHanoiGeometry(HANOI_MAP, "street", true, false, true);
        void resource.promise.catch(() => {});
      } catch {
        // Lượt vào phố bình thường vẫn có đường dựng không cần Worker.
      }
    });
    return unsubscribe;
  }, [bridge, enabled]);
}
