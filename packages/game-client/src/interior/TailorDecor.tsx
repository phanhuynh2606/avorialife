import { useMemo } from "react";
import * as THREE from "three/webgpu";
import { NPC_SHOP_FIXTURE, type NpcShopDef } from "@avoria/game-config";
import { makeKit, v } from "../kit";
import { useDispose } from "../hooks/use-dispose";
import { ZoneSign } from "./shell";

const PALETTE = {
  wood: "#87664d",
  ivory: "#f3e7d0",
  brass: "#bd945a",
  rose: "#c88091",
  teal: "#698e85",
  gold: "#d6b674",
  panel: "#ead7bd",
};

const GARMENT_PROFILE = [
  [0.39, 0.48],
  [0.35, 0.64],
  [0.26, 0.87],
  [0.17, 1.12],
  [0.21, 1.36],
  [0.27, 1.6],
  [0.14, 1.68],
  [0.09, 1.7],
] as const;
function clothFront(x: number, y: number) {
  for (let i = 1; i < GARMENT_PROFILE.length; i++) {
    const [a, ay] = GARMENT_PROFILE[i - 1]!;
    const [b, by] = GARMENT_PROFILE[i]!;
    if (y <= by) {
      const radius = THREE.MathUtils.lerp(
        a,
        b,
        THREE.MathUtils.clamp((y - ay) / (by - ay), 0, 1),
      );
      return Math.sqrt(Math.max(0, radius * radius - x * x)) * 0.62 + 0.008;
    }
  }
  return 0.05;
}

/** Closed, softly bevelled furniture profiles; metres, Y up, centre origin. */
function roundedPanel(w: number, h: number, depth: number, radius = 0.04) {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2 + radius, -h / 2);
  shape.lineTo(w / 2 - radius, -h / 2);
  shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + radius);
  shape.lineTo(w / 2, h / 2 - radius);
  shape.quadraticCurveTo(w / 2, h / 2, w / 2 - radius, h / 2);
  shape.lineTo(-w / 2 + radius, h / 2);
  shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - radius);
  shape.lineTo(-w / 2, -h / 2 + radius);
  shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + radius, -h / 2);
  return new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSize: 0.015,
    bevelThickness: 0.015,
    bevelSegments: 1,
    steps: 1,
    curveSegments: 3,
  }).translate(0, 0, -depth / 2);
}

export function buildTailorDecor(def: NpcShopDef) {
  const K = makeKit(PALETTE, 173);
  const display = def.fixtures.find(
    (f) => f.kind === NPC_SHOP_FIXTURE.MANNEQUINS,
  );
  if (!display) return [];
  const cx = display.x + display.w / 2;
  const cz = display.y + display.h / 2;
  // Every display element stays inside the existing collision footprint.
  K.add("wood", roundedPanel(display.w - 0.2, 0.18, display.h - 0.2), [
    cx,
    0.105,
    cz,
  ]);
  K.add("panel", roundedPanel(display.w - 0.28, 0.045, display.h - 0.28), [
    cx,
    0.218,
    cz,
  ]);
  for (const [i, tone] of (["rose", "teal", "gold"] as const).entries()) {
    const x = cx + (i - 1) * 1.7;
    const back = cz - display.h / 2 + 0.18;
    const arch = new THREE.Shape();
    arch.moveTo(-0.72, 0);
    arch.lineTo(0.72, 0);
    arch.lineTo(0.72, 1.9);
    arch.absarc(0, 1.9, 0.72, 0, Math.PI, false);
    arch.closePath();
    K.add(
      "ivory",
      new THREE.ExtrudeGeometry(arch, {
        depth: 0.08,
        bevelEnabled: true,
        bevelSize: 0.025,
        bevelThickness: 0.025,
        bevelSegments: 1,
        curveSegments: 10,
      }),
      [x, 0.24, back],
    );
    K.add("brass", new THREE.CylinderGeometry(0.31, 0.34, 0.08, 20), [
      x,
      0.28,
      cz,
    ]);
    K.rod("brass", v(x, 0.32, cz), v(x, 1.88, cz), 0.025);
    // A continuous elliptical loft rounds the bust, waist and flared hem.
    const garment = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0, 0.48),
        ...GARMENT_PROFILE.map(([radius, y]) => new THREE.Vector2(radius, y)),
        new THREE.Vector2(0, 1.7),
      ],
      24,
    ).scale(1, 1, 0.62);
    K.add(tone, garment, [x, 0.24, cz]);
    for (const side of [-1, 1]) {
      K.rod(
        tone,
        v(x + side * 0.22, 1.8, cz),
        v(x + side * 0.42, 1.37, cz),
        0.105,
      );
    }
    K.add("ivory", new THREE.CylinderGeometry(0.065, 0.085, 0.12, 12), [
      x,
      2.0,
      cz,
    ]);
    for (let button = 0; button < 5; button++) {
      K.add("brass", new THREE.SphereGeometry(0.018, 6, 4), [
        x + 0.08,
        1.83 - button * 0.09,
        cz + clothFront(0.08, 1.59 - button * 0.09),
      ]);
    }
    for (const [dx, dy] of [
      [-0.15, 1.16],
      [0.18, 0.75],
    ]) {
      for (let petal = 0; petal < 5; petal++) {
        const angle = (petal * Math.PI * 2) / 5;
        K.add(
          "ivory",
          new THREE.SphereGeometry(0.024, 6, 4).scale(1, 1, 0.28),
          [
            x + dx! + Math.cos(angle) * 0.032,
            0.24 + dy! + Math.sin(angle) * 0.032,
            cz +
              clothFront(
                dx! + Math.cos(angle) * 0.032,
                dy! + Math.sin(angle) * 0.032,
              ),
          ],
        );
      }
    }
  }
  // Picture rails and inset wall panels give the room a human scale.
  for (let x = 0.75; x < def.w; x += 1.5) {
    K.add("panel", roundedPanel(1.33, 0.85, 0.045), [x, 0.62, 0.07]);
  }
  K.add("wood", K.box(def.w, 0.08, 0.09), [def.w / 2, 1.13, 0.1]);
  // Pendants hang from the ceiling, with shades enclosing the light source.
  for (const x of [def.w * 0.3, def.w * 0.7]) {
    const z = def.d * 0.48;
    K.rod("brass", v(x, 3.49, z), v(x, 4.2, z), 0.018);
    const shade = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.08, 0.26),
        new THREE.Vector2(0.2, 0.21),
        new THREE.Vector2(0.39, 0),
        new THREE.Vector2(0.36, -0.025),
        new THREE.Vector2(0.18, 0.18),
        new THREE.Vector2(0.08, 0.22),
        new THREE.Vector2(0.08, 0.26),
      ],
      20,
    );
    K.add("rose", shade, [x, 3.23, z]);
    K.add("ivory", new THREE.SphereGeometry(0.095, 10, 6), [x, 3.24, z]);
  }
  // Sewing tools sit on the existing counter, away from the walking aisle.
  const { counter, desk } = def;
  K.add("ivory", roundedPanel(0.65, 0.05, 0.42), [
    counter.x + 0.6,
    1.18,
    counter.y,
  ]);
  K.add("teal", roundedPanel(0.36, 0.25, 0.19), [
    counter.x + 0.68,
    1.33,
    counter.y,
  ]);
  K.add("brass", new THREE.CylinderGeometry(0.045, 0.045, 0.14, 10), [
    counter.x + 0.68,
    1.54,
    counter.y,
  ]);
  for (let i = 0; i < 4; i++) {
    K.add(i % 2 ? "teal" : "rose", roundedPanel(0.7, 0.055, 0.5), [
      desk.x + desk.w - 0.7,
      1.19 + i * 0.065,
      counter.y,
    ]);
  }
  return K.finish();
}

export function TailorDecor({ def }: { def: NpcShopDef }) {
  const parts = useMemo(() => buildTailorDecor(def), [def]);
  useDispose(parts, (entries) =>
    entries.forEach(([, geometry]) => geometry.dispose()),
  );
  return (
    <>
      {parts.map(([slot, geometry]) => (
        <mesh key={slot} geometry={geometry} castShadow receiveShadow>
          <meshStandardMaterial
            vertexColors
            roughness={slot === "brass" ? 0.4 : 0.82}
            metalness={slot === "brass" ? 0.45 : 0}
          />
        </mesh>
      ))}
      <ZoneSign name={def.name} x={def.w / 2} y={0.2} h={3.45} size={4.3} onWall />
    </>
  );
}
