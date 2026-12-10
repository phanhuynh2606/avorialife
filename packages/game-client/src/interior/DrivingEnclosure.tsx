// Tường bao khu sát hạch: thân vữa cùng chất với Nhà điều hành, chân sơn xanh xám, mũ xám,
// trụ nhỏ đều dọc tường và trụ cao hơn hai bên cổng. Hai lượt vẽ cho cả tường bao.
import { useMemo } from "react";
import * as THREE from "three/webgpu";
import { useDispose } from "../hooks/use-dispose";
import { PlasterMesh, mergeBoxes, plasterBox } from "./plaster-walls";
import {
  ENCLOSURE_HEIGHT as HEIGHT,
  ENCLOSURE_THICKNESS as THICKNESS,
  enclosurePlan,
  type EnclosurePlan,
  type Precinct,
} from "./driving-enclosure-plan";

const BASE = "#6f887b";
const CAP = "#b5bcb4";
const PILLAR = 0.46;
const POST = 0.7;

function paintBox(
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
  color: THREE.Color,
) {
  const box = new THREE.BoxGeometry(width, height, depth).translate(x, y, z);
  const shade = new Float32Array(box.getAttribute("position").count * 3);
  for (let i = 0; i < shade.length; i += 3)
    shade.set([color.r, color.g, color.b], i);
  box.setAttribute("color", new THREE.BufferAttribute(shade, 3));
  return box;
}

function buildEnclosure({ runs, pillars, posts }: EnclosurePlan) {
  const bodies = runs.map(({ x, z, length, alongX }) =>
    plasterBox(
      alongX ? length : THICKNESS,
      HEIGHT,
      alongX ? THICKNESS : length,
      x,
      HEIGHT / 2,
      z,
    ),
  );
  for (const [x, z] of pillars)
    bodies.push(plasterBox(PILLAR, HEIGHT + 0.18, PILLAR, x, (HEIGHT + 0.18) / 2, z));
  for (const [x, z] of posts)
    bodies.push(plasterBox(POST, HEIGHT + 0.55, POST, x, (HEIGHT + 0.55) / 2, z));
  const base = new THREE.Color(BASE);
  const cap = new THREE.Color(CAP);
  const trims = runs.flatMap(({ x, z, length, alongX }) => [
    paintBox(alongX ? length : THICKNESS + 0.06, 0.5, alongX ? THICKNESS + 0.06 : length, x, 0.25, z, base),
    paintBox(alongX ? length : THICKNESS + 0.14, 0.14, alongX ? THICKNESS + 0.14 : length, x, HEIGHT + 0.07, z, cap),
  ]);
  for (const [x, z] of pillars)
    trims.push(paintBox(PILLAR + 0.16, 0.1, PILLAR + 0.16, x, HEIGHT + 0.23, z, cap));
  for (const [x, z] of posts)
    trims.push(
      paintBox(POST + 0.12, 0.3, POST + 0.12, x, 0.15, z, base),
      paintBox(POST + 0.18, 0.12, POST + 0.18, x, HEIGHT + 0.61, z, cap),
    );
  return { plaster: mergeBoxes(bodies), trims: mergeBoxes(trims) };
}

/** `area`: khu có thể đi; tường và mọi chi tiết đều nằm ngoài hàng rào của nó. */
export function DrivingEnclosure({ area }: { area: Precinct }) {
  const { plaster, trims } = useMemo(() => buildEnclosure(enclosurePlan(area)), [area]);
  useDispose(trims, (geometry) => geometry.dispose());
  return (
    <>
      <PlasterMesh geometry={plaster} />
      <mesh geometry={trims}>
        <meshStandardMaterial vertexColors roughness={0.95} />
      </mesh>
    </>
  );
}
