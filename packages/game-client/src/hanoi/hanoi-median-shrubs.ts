import type { HanoiPoint } from "@avoria/game-config";

/** Trục dọc của bồn cây giữa đường: cạnh dài nhất, chiều rộng có dấu và khoảng cách tới mép bồn. */
export function medianHedgeAxis(ring: HanoiPoint[]) {
  const edges = ring
    .map((a, i) => {
      const b = ring[(i + 1) % ring.length]!;
      return { a, dx: b.x - a.x, dy: b.y - a.y, length: Math.hypot(b.x - a.x, b.y - a.y) };
    })
    .filter(({ length }) => length > 1e-6);
  const { a, dx, dy, length } = edges.reduce((longest, edge) => (edge.length > longest.length ? edge : longest));
  const ux = dx / length, uy = dy / length;
  const width = ring
    .map((p) => (p.y - a.y) * ux - (p.x - a.x) * uy)
    .reduce((largest, v) => (Math.abs(v) > Math.abs(largest) ? v : largest), 0);
  const side = Math.sign(width);
  return {
    length,
    width,
    at: (u: number, v: number): HanoiPoint => ({ x: a.x + ux * u - uy * v, y: a.y + uy * u + ux * v }),
    clearance: (p: HanoiPoint) =>
      Math.min(...edges.map(({ a, dx, dy, length }) => (side * (dx * (p.y - a.y) - dy * (p.x - a.x))) / length)),
  };
}
