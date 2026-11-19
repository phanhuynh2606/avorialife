import { WORLD_CONFIG } from "@avoria/game-config";

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

export function computeViewBox(
  centerX: number,
  centerY: number,
  zoom: number,
  aspect: number,
) {
  const safeAspect = Math.max(0.6, aspect);
  const vw =
    Math.max(WORLD_CONFIG.width, WORLD_CONFIG.height * safeAspect) / zoom;
  const vh = vw / safeAspect;
  const x =
    vw >= WORLD_CONFIG.width
      ? WORLD_CONFIG.width / 2 - vw / 2
      : clamp(centerX - vw / 2, 0, WORLD_CONFIG.width - vw);
  const y =
    vh >= WORLD_CONFIG.height
      ? WORLD_CONFIG.height / 2 - vh / 2
      : clamp(centerY - vh / 2, 0, WORLD_CONFIG.height - vh);
  return { x, y, vw, vh };
}
