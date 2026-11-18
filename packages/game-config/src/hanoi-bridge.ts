import type { Point } from "./hanoi-walk";

export const THE_HUC = {
  island: { x: 162.44, y: -282.62 },
  shore: { x: 212.05, y: -278.16 },
  viewpoint: { x: 217.5, y: -277.7 },
};

const DX = THE_HUC.shore.x - THE_HUC.island.x;
const DY = THE_HUC.shore.y - THE_HUC.island.y;
const LENGTH = Math.hypot(DX, DY);

export function bridgeCoordinates(point: Point) {
  const x = point.x - THE_HUC.island.x;
  const y = point.y - THE_HUC.island.y;
  return {
    along: (x * DX + y * DY) / LENGTH,
    across: (x * DY - y * DX) / LENGTH,
  };
}

export function onHanoiBridge(point: Point) {
  const { along, across } = bridgeCoordinates(point);
  // Leave clearance inside the 6.8 m railing and overlap both landings.
  return along >= -1.5 && along <= LENGTH + 1.5 && Math.abs(across) <= 2.6;
}

export function bridgeFootHeight(point: Point) {
  if (!onHanoiBridge(point)) return undefined;
  const { along } = bridgeCoordinates(point);
  const t = Math.max(0, Math.min(1, along / LENGTH));
  // Smooth walking envelope measured from the GLB deck: top at 0.235–1.435 m.
  const landing = Math.max(
    0,
    Math.min(1, (along + 1.5) / 1.5, (LENGTH + 1.5 - along) / 1.5),
  );
  return 0.08 + landing * (0.155 + 1.2 * Math.sin(Math.PI * t));
}
