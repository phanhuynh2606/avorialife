import { useEffect, useMemo } from "react";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Shape, ShapeGeometry } from "three/webgpu";
import {
  DRIVING_A1_ISLANDS,
  DRIVING_B_ISLANDS,
  DRIVING_FORMER_B_ISLANDS,
  type Point,
} from "@avoria/game-config";
import {
  DrivingGroundBatch,
  type DrivingGroundPart,
} from "./DrivingGroundBatch";

interface DrivingGroundIslandsProps {
  showFigureEight: boolean;
  formerB?: boolean;
}

export function DrivingGroundIslands({
  showFigureEight,
  formerB,
}: DrivingGroundIslandsProps) {
  const { grass, curb } = useMemo(() => {
    const curb: DrivingGroundPart[] = [];
    const rounded = showFigureEight
      ? DRIVING_A1_ISLANDS
      : DRIVING_FORMER_B_ISLANDS;
    const outlines: readonly Point[][] =
      !showFigureEight && !formerB
        ? DRIVING_B_ISLANDS.map((island) => island.map(([x, y]) => ({ x, y })))
        : rounded.map(({ x, y, w, h, radius }) => {
            const outline: Point[] = [];
            const corners = [
              [x + w - radius, y + h - radius],
              [x + radius, y + h - radius],
              [x + radius, y + radius],
              [x + w - radius, y + radius],
            ] as const;
            corners.forEach(([cx, cy], i) => {
              const steps = showFigureEight ? 24 : 5;
              for (let step = 0; step <= steps; step++) {
                const theta = ((i + step / steps) * Math.PI) / 2;
                const p = {
                  x: cx + radius * Math.cos(theta),
                  y: cy + radius * Math.sin(theta),
                };
                const prev = outline.at(-1);
                if (!prev || Math.hypot(prev.x - p.x, prev.y - p.y) > 0.01)
                  outline.push(p);
              }
            });
            return outline;
          });
    const surfaces = outlines.map((outline) => {
      const shape = new Shape();
      let stripe = 0;
      outline.forEach((from, i) => {
        if (i === 0) shape.moveTo(from.x, -from.y);
        else shape.lineTo(from.x, -from.y);
        const to = outline[(i + 1) % outline.length]!;
        const dx = to.x - from.x;
        const dz = to.y - from.y;
        const length = Math.hypot(dx, dz);
        if (length < 0.01) return;
        const count = Math.ceil(length / 1.25);
        for (let j = 0; j < count; j++) {
          const t = (j + 0.5) / count;
          curb.push({
            at: [from.x + t * dx, 0.08, from.y + t * dz],
            size: [0.22, 0.16, length / count + 0.018],
            yaw: Math.atan2(dx, dz),
            color: stripe++ % 2 === 0 ? "#af3630" : "#eee9da",
          });
        }
      });
      shape.closePath();
      return new ShapeGeometry(shape)
        .rotateX(-Math.PI / 2)
        .translate(0, 0.105, 0);
    });
    const grass = mergeGeometries(surfaces);
    surfaces.forEach((surface) => surface.dispose());
    return { grass, curb };
  }, [showFigureEight, formerB]);
  useEffect(() => () => grass.dispose(), [grass]);
  return (
    <>
      <mesh geometry={grass}>
        <meshStandardMaterial color="#648950" roughness={1} />
      </mesh>
      <DrivingGroundBatch parts={curb} />
    </>
  );
}
