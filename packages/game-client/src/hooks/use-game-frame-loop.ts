import { useThree } from "@react-three/fiber";
import { useEffect } from "react";

import type { FpsLimit } from "../bridge";

/** R3F advance() ở chế độ manual nhận thời gian tích lũy bằng giây. */
export function startGameFrameLoop(elapsedSeconds: number, advance: (seconds: number) => void, limitFps: FpsLimit) {
  const frameMs = limitFps ? 1000 / limitFps : 0;
  let previous = performance.now();
  let next = previous + frameMs;
  let request = requestAnimationFrame(tick);
  function tick(now: number) {
    request = requestAnimationFrame(tick);
    // Timestamp của trình duyệt có thể làm tròn ngay trước mốc 60 Hz.
    if (now <= previous || (limitFps && now + 0.5 < next)) return;
    elapsedSeconds += (now - previous) / 1000;
    previous = now;
    if (limitFps) next += (1 + Math.floor((now + 0.5 - next) / frameMs)) * frameMs;
    advance(elapsedSeconds);
  }
  return () => cancelAnimationFrame(request);
}

export function useGameFrameLoop(paused: boolean, limitFps: FpsLimit) {
  const get = useThree((state) => state.get);
  useEffect(() => {
    if (paused) return;
    let stop: (() => void) | undefined;
    function sync() {
      stop?.();
      stop = undefined;
      if (!document.hidden) {
        const { clock, advance } = get();
        stop = startGameFrameLoop(clock.elapsedTime, advance, limitFps);
      }
    }
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      stop?.();
    };
  }, [get, paused, limitFps]);
}
