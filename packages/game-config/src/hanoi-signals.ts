import { HANOI_MAP } from "./hanoi-map";
import { junctionMarkingRadius, markingNetwork } from "./hanoi-street-layout";
import { roadWidth } from "./hanoi-roads";
import { toHanoiWorld } from "./hanoi-world";
import type { ShipperConfig } from "./shipper";

export const SIGNAL_PHASE = {
  GREEN: "green",
  YELLOW: "yellow",
  RED: "red",
} as const;
export function signalPhase(
  at: number,
  axis: number,
  cfg: ShipperConfig["trafficSignals"],
) {
  const half = cfg.greenSeconds + cfg.yellowSeconds + cfg.allRedSeconds;
  const t = (at / 1000 + axis * half) % (2 * half);
  if (t < cfg.greenSeconds) return SIGNAL_PHASE.GREEN;
  if (t < cfg.greenSeconds + cfg.yellowSeconds) return SIGNAL_PHASE.YELLOW;
  return SIGNAL_PHASE.RED;
}

// ux,uy point out of the junction, towards the approaching driver.
function planSignals() {
  const { junctions } = markingNetwork(HANOI_MAP.roads);
  return junctions.flatMap((node) => {
    if (
      node.edges.length !== 4 ||
      !node.edges.some((e) => e.width >= roadWidth("tertiary") || e.way)
    )
      return [];
    const reach = junctionMarkingRadius(node) + 0.9;
    const arms = node.edges
      .map((e) => {
        const p = (e.a === node ? e.b : e.a).p;
        const ux = (p.x - node.p.x) / e.length;
        const uy = (p.y - node.p.y) / e.length;
        return {
          ux,
          uy,
          angle: Math.atan2(uy, ux),
          length: e.length,
          width: e.width,
          way: e.a === node ? e.way : -e.way,
        };
      })
      .sort((a, b) => a.angle - b.angle);
    if (
      arms.some(
        (a, i) =>
          a.length < reach - 2 ||
          a.width < 5 ||
          a.ux * arms[(i + 2) % 4]!.ux + a.uy * arms[(i + 2) % 4]!.uy > -0.8,
      )
    )
      return [];
    return arms.flatMap(({ ux, uy, width, way }, i) => {
      if (way > 0) return [];
      const offset = way ? 0 : width / 4;
      const center = toHanoiWorld({
        x: node.p.x + ux * reach + uy * offset,
        y: node.p.y + uy * reach - ux * offset,
      });
      return [
        { ...center, ux, uy, axis: i % 2, halfWidth: width / 2 - offset },
      ];
    });
  });
}
export const HANOI_SIGNALS = planSignals();
