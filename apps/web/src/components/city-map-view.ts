import { WORLD_CONFIG } from "@avoria/game-config";

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

/** Lề quanh thế giới (m) để ghim/ảnh công trình sát mép bản đồ không bị cắt khi lấp khung. */
export const MAP_PAD = 20;
/** Cỡ vùng bản đồ tính cả lề. */
export const MAP_W = WORLD_CONFIG.width + MAP_PAD * 2;
export const MAP_H = WORLD_CONFIG.height + MAP_PAD * 2;

export function computeViewBox(
  centerX: number,
  centerY: number,
  zoom: number,
  aspect: number,
) {
  const safeAspect = Math.max(0.6, aspect);
  const vw = Math.max(MAP_W, MAP_H * safeAspect) / zoom;
  const vh = vw / safeAspect;
  const x =
    vw >= MAP_W
      ? WORLD_CONFIG.width / 2 - vw / 2
      : clamp(centerX - vw / 2, -MAP_PAD, WORLD_CONFIG.width + MAP_PAD - vw);
  const y =
    vh >= MAP_H
      ? WORLD_CONFIG.height / 2 - vh / 2
      : clamp(centerY - vh / 2, -MAP_PAD, WORLD_CONFIG.height + MAP_PAD - vh);
  return { x, y, vw, vh };
}
