import { HANOI_SURFACE } from "@avoria/game-config";
import type { StreetTreeInstance } from "../trees";

export function perimeterTreeInstances(length: number): StreetTreeInstance[] {
  return Array.from({ length: Math.floor(length / 14) }, (_, i) => ({
    position: [7 + i * 14 - length / 2, HANOI_SURFACE.greenery, -3.6 - (i % 3) * 1.1],
    scale: 0.66 + (i % 5) * 0.055,
    rotationY: i * 2.4,
  }));
}
