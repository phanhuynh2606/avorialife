import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";

const WINDOW_FRAMES = 240;
const MOBILE_DOWNGRADE_FPS = 30;
const MOBILE_FPS_SAMPLE_MS = 1000;
const MOBILE_SLOW_SAMPLES = 5;
const FRAME_CLOCK_TOLERANCE_MS = 0.5;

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

export function createResolutionGovernor(minScale: number, mobile = false) {
  const recent: number[] = [];
  const sorted: number[] = [];
  let cursor = 0;
  let stutterCount = 0;
  let scale = 1;
  let slowMs = 0;
  let fastMs = 0;
  let floorMs = 0;
  let floorFrames = 0;
  let sampleMs = 0;
  let sampleFrames = 0;
  let slowSamples = 0;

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
      sampleMs = sampleFrames = slowSamples = 0;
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
        sampleMs = sampleFrames = slowSamples = 0;
        clearStreaks();
        return false;
      }

      if (mobile) {
        sampleMs += dtMs;
        sampleFrames++;
        if (sampleMs >= MOBILE_FPS_SAMPLE_MS) {
          const fps =
            (sampleFrames * 1000) / (sampleMs - FRAME_CLOCK_TOLERANCE_MS);
          slowSamples = fps < MOBILE_DOWNGRADE_FPS ? slowSamples + 1 : 0;
          sampleMs = sampleFrames = 0;
          if (slowSamples >= MOBILE_SLOW_SAMPLES) {
            slowSamples = 0;
            return true;
          }
        }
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
      } else if (!mobile && floorMs >= 20_000 && floorFrames >= 200) {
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
  mobile: boolean,
  idle: RefObject<boolean>,
) {
  const gl = useThree((state) => state.gl);
  const { width, height } = useThree((state) => state.size);
  const governor = useMemo(
    () => createResolutionGovernor(preset.minScale, mobile),
    [preset, mobile],
  );
  const skipFrame = useRef(true);
  const wasIdle = useRef(false);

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
      if (wasIdle.current !== idle.current) {
        wasIdle.current = idle.current;
        skipFrame.current = true;
        governor.resetSamples();
      }
      if (skipFrame.current) skipFrame.current = false;
      else if (governor.sample(dt * 1000, adaptive && !idle.current))
        onDowngrade();
    }
    // R3F có thể đặt lại DPR khi resize, nên áp cap trước khi render.
    applyPixelRatio();
  }, -1);

  return governor;
}
