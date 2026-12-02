import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";

const WINDOW_FRAMES = 240;

interface ResolutionPreset {
  mpx: number;
  dpr: number;
  minScale: number;
}

export function effectivePixelRatio(
  width: number,
  height: number,
  preset: Pick<ResolutionPreset, "mpx" | "dpr">,
  scale: number,
) {
  return (
    Math.min(
      preset.dpr,
      Math.sqrt((preset.mpx * 1e6) / Math.max(1, width * height)),
    ) * scale
  );
}

export function createResolutionGovernor(minScale: number) {
  const recent: number[] = [];
  const sorted: number[] = [];
  let cursor = 0;
  let stutterCount = 0;
  let scale = 1;
  let slowMs = 0;
  let fastMs = 0;
  let floorMs = 0;
  let floorFrames = 0;

  function percentile(p: number) {
    return sorted[Math.ceil(sorted.length * p) - 1] ?? 0;
  }

  function clearStreaks() {
    slowMs = fastMs = floorMs = floorFrames = 0;
  }

  return {
    get scale() {
      return scale;
    },
    metrics: () => ({
      p90Ms: percentile(0.9),
      p95Ms: percentile(0.95),
      stutterCount,
    }),
    resetSamples() {
      recent.length = sorted.length = cursor = stutterCount = 0;
      clearStreaks();
    },
    sample(dtMs: number, adaptive: boolean) {
      if (!(dtMs > 0)) return false;
      const expired = recent[cursor];
      if (expired !== undefined) {
        sorted.splice(sorted.indexOf(expired), 1);
        if (expired > 100) stutterCount--;
      }
      recent[cursor] = dtMs;
      cursor = (cursor + 1) % WINDOW_FRAMES;
      if (dtMs > 100) stutterCount++;
      let lo = 0;
      let hi = sorted.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (sorted[mid]! < dtMs) lo = mid + 1;
        else hi = mid;
      }
      sorted.splice(lo, 0, dtMs);

      if (!adaptive) {
        clearStreaks();
        return false;
      }

      const p90 = percentile(0.9);
      slowMs = scale > minScale && p90 > 33 ? slowMs + dtMs : 0;
      fastMs = scale < 1 && p90 < 18 ? fastMs + dtMs : 0;
      if (scale === minScale && p90 > 50) {
        floorMs += dtMs;
        floorFrames++;
      } else {
        floorMs = floorFrames = 0;
      }

      if (slowMs >= 5000 || fastMs >= 45_000) {
        const next =
          Math.round((scale + (slowMs >= 5000 ? -0.1 : 0.1)) * 100) / 100;
        scale = Math.min(1, Math.max(minScale, next));
        clearStreaks();
      } else if (floorMs >= 20_000 && floorFrames >= 200) {
        clearStreaks();
        return true;
      }
      return false;
    },
  };
}

export function useResolutionGovernor(
  preset: ResolutionPreset,
  active: boolean,
  adaptive: boolean,
  onDowngrade: () => void,
) {
  const gl = useThree((state) => state.gl);
  const { width, height } = useThree((state) => state.size);
  const governor = useMemo(
    () => createResolutionGovernor(preset.minScale),
    [preset],
  );
  const skipFrame = useRef(true);

  function applyPixelRatio() {
    const ratio = effectivePixelRatio(width, height, preset, governor.scale);
    if (gl.getPixelRatio() !== ratio) gl.setPixelRatio(ratio);
  }

  useLayoutEffect(() => {
    applyPixelRatio();
  });

  useLayoutEffect(() => {
    function reset() {
      governor.resetSamples();
      skipFrame.current = true;
    }
    reset();
    document.addEventListener("visibilitychange", reset);
    return () => document.removeEventListener("visibilitychange", reset);
  }, [active, adaptive, governor]);

  useFrame((_, dt) => {
    if (active && !document.hidden) {
      if (skipFrame.current) skipFrame.current = false;
      else if (governor.sample(dt * 1000, adaptive)) onDowngrade();
    }
    // R3F có thể đặt lại DPR khi resize, nên áp cap trước khi render.
    applyPixelRatio();
  }, -1);

  return governor;
}
