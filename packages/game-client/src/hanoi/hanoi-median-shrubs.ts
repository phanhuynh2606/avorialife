import type { HanoiPoint } from "@avoria/game-config";
import * as THREE from "three/webgpu";
import { paintGeometry } from "./geo-utils";

const GREENS = ["#365725", "#415f29", "#4e7130", "#587b37", "#628342"];

export function buildMedianShrubs(rings: HanoiPoint[][], top: number) {
  const leaf = new THREE.IcosahedronGeometry(1);
  const parts = rings.flatMap((ring) => {
    const edges = ring
      .map((a, i) => {
        const b = ring[(i + 1) % ring.length]!;
        return {
          a,
          dx: b.x - a.x,
          dy: b.y - a.y,
          length: Math.hypot(b.x - a.x, b.y - a.y),
        };
      })
      .filter(({ length }) => length > 1e-6);
    const longest = edges.reduce((longest, edge) =>
      edge.length > longest.length ? edge : longest,
    );
    const { a, dx, dy, length } = longest;
    const ux = dx / length,
      uy = dy / length;
    const across = (p: HanoiPoint) => (p.y - a.y) * ux - (p.x - a.x) * uy;
    const offsets = ring.map(across);
    const width = offsets.reduce(
      (largest, v) => (Math.abs(v) > Math.abs(largest) ? v : largest),
      0,
    );
    const side = Math.sign(width);
    const columns = Math.ceil(length / 0.39);
    const bushes: THREE.BufferGeometry[] = [];
    for (const row of [0.3, 0.7]) {
      for (let i = 0; i < columns; i++) {
        const gap = length / columns;
        const u = (i + (row < 0.5 ? 0.36 : 0.7)) * gap;
        const v = width * row + Math.sin(i * 1.72 + a.x) * 0.045;
        const x = a.x + ux * u - uy * v,
          y = a.y + uy * u + ux * v;
        const clearance = Math.min(
          ...edges.map(
            ({ a, dx, dy, length }) =>
              (side * (dx * (y - a.y) - dy * (x - a.x))) / length,
          ),
        );
        if (clearance < 0.13) continue;
        const seed = Math.abs(Math.sin(x * 12.9 + y * 7.37));
        const radius = Math.min(0.29 + seed * 0.09, clearance);
        const height = 0.16 + seed * 0.1;
        const color =
          GREENS[
            Math.min(GREENS.length - 1, Math.floor(seed * GREENS.length))
          ]!;
        bushes.push(
          paintGeometry(
            leaf
              .clone()
              .rotateY(seed * Math.PI)
              .scale(radius, height, radius)
              .translate(x, top + 0.035, y),
            color,
          ),
        );
      }
    }
    return bushes;
  });
  leaf.dispose();
  return parts;
}
