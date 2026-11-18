import { Character, SAMPLE_LOOKS } from "@avoria/game-client";
import { memo, useEffect, useMemo } from "react";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as THREE from "three/webgpu";
import {
  COURT_DEPTH,
  COURT_PLANTERS,
  COURT_WIDTH,
  GATE_Z,
  HANOI_GATES,
  HANOI_SERVICES,
  HANOI_STALLS,
  HANOI_SURFACE,
  NGOC_SON,
  PARK_TREES,
  STALL_Z,
  THE_HUC,
  TURTLE_TOWER,
  courtPoint,
  type HanoiGate,
} from "./hanoi-layout";

function buildDetails() {
  const parts: THREE.BufferGeometry[] = [];
  const matrix = new THREE.Matrix4();
  const add = (geometry: THREE.BufferGeometry, color: string) => {
    geometry.applyMatrix4(matrix);
    const tint = new THREE.Color(color);
    const colors = new Float32Array(geometry.attributes.position!.count * 3);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    parts.push(geometry);
  };
  const box = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    tilt = 0,
  ) =>
    add(new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z), color);

  const tree = (
    x: number,
    z: number,
    size: number,
    tint: string,
    base: number,
  ) => {
    box(x, base + size, z, 0.2 * size, 2 * size, 0.2 * size, "#69523b");
    for (const [dx, y, dz, radius] of [
      [0, 2.48, 0, 1.15],
      [-0.64, 2.05, 0.32, 0.83],
      [0.68, 2.19, -0.23, 0.98],
    ] as const)
      add(
        new THREE.SphereGeometry(radius * size, 9, 6)
          .scale(1, 0.67, 0.85)
          .translate(x + dx * size, base + y * size, z + dz * size),
        tint,
      );
  };
  for (const gate of HANOI_GATES) {
    matrix
      .makeRotationY(THREE.MathUtils.degToRad(gate.angle))
      .setPosition(gate.x, 0, gate.y);
    const floor = HANOI_SURFACE.court;
    box(0, floor - 0.075, 0, COURT_WIDTH, 0.15, COURT_DEPTH, "#c5b59c");
    for (let x = -6; x <= 6; x += 2)
      box(x, floor + 0.004, 0, 0.027, 0.004, 10.9, "#a3957c");
    for (let z = -4; z <= 4; z += 2)
      box(0, floor + 0.007, z, 13.9, 0.004, 0.027, "#a3957c");
    for (const { x, z, width, depth } of COURT_PLANTERS) {
      box(x, floor + 0.18, z, width, 0.36, depth, "#9b8770");
      box(x, floor + 0.375, z, width - 0.17, 0.04, depth - 0.17, "#637e49");
      box(
        x,
        floor + 0.42,
        z - depth / 2 + 0.17,
        width - 0.08,
        0.1,
        0.31,
        "#7f6047",
      );
      tree(x, z + 0.09, 0.94, "#617f4e", floor + 0.39);
      for (const [dx, color] of [
        [-0.65, "#bb6959"],
        [0.58, "#d2a25d"],
      ] as const)
        add(
          new THREE.SphereGeometry(0.26, 7, 4)
            .scale(1, 0.71, 1)
            .translate(x + dx, floor + 0.52, z + 0.19),
          color,
        );
    }
    for (const x of [-2.08, 2.08]) {
      box(x, 1.63, GATE_Z, 0.54, 3.1, 0.65, "#ddc89d");
      box(x, 0.24, GATE_Z, 0.62, 0.32, 0.73, "#817769");
      box(x, 2.95, GATE_Z, 0.69, 0.22, 0.79, "#be9c67");
    }
    box(0, 3.12, GATE_Z, 4.78, 0.39, 0.76, "#d4b480");
    for (const side of [-1, 1]) {
      box(
        0,
        3.57,
        GATE_Z + side * 0.35,
        5.24,
        0.18,
        0.9,
        "#8c4333",
        side * 0.39,
      );
      for (let x = -2.42; x < 2.5; x += 0.23)
        box(
          x,
          3.66,
          GATE_Z + side * 0.35,
          0.065,
          0.085,
          0.86,
          "#a3543d",
          side * 0.39,
        );
      box(0, 2.65, GATE_Z + 0.29 * side, 1.74, 0.28, 0.065, "#52382b");
    }
    box(0, 4.02, GATE_Z, 3.44, 0.52, 0.14, "#722e28");

    for (const stall of HANOI_STALLS) {
      const x = stall.x;
      box(x, 0.57, STALL_Z + 0.54, 2.52, 0.94, 0.57, "#78604a");
      box(x, 1.08, STALL_Z + 0.54, 2.73, 0.11, 0.67, "#bf985e");
      box(x, 1.28, STALL_Z - 0.69, 2.56, 2.38, 0.15, "#a78055");
      for (const leg of [-1.24, 1.24])
        for (const z of [-0.69, 0.73])
          box(x + leg, 1.22, STALL_Z + z, 0.11, 2.28, 0.11, "#675241");
      box(x, 2.43, STALL_Z, 2.95, 0.12, 1.85, stall.color, 0.12);
      box(x, 2.23, STALL_Z + 0.91, 2.92, 0.27, 0.09, stall.color);
      for (const offset of [-0.82, 0.84]) {
        box(x + offset, 1.24, STALL_Z + 0.55, 0.52, 0.2, 0.37, "#9b7145");
        box(x + offset, 1.36, STALL_Z + 0.55, 0.43, 0.1, 0.29, stall.color);
      }
    }
    const front = courtPoint(gate, 0, COURT_DEPTH / 2);
    const dx = gate.entrance.x - front.x;
    const dz = gate.entrance.y - front.y;
    matrix
      .makeRotationY(Math.atan2(dx, dz))
      .setPosition(front.x + dx / 2, 0, front.y + dz / 2);
    box(
      0,
      HANOI_SURFACE.entrance - 0.03,
      0,
      3.9,
      0.06,
      Math.hypot(dx, dz) + 0.3,
      "#b4a58c",
    );
    matrix
      .makeRotationY(THREE.MathUtils.degToRad(gate.angle))
      .setPosition(gate.x, 0, gate.y);
    for (const side of [-7.6, 7.6])
      tree(side, GATE_Z - 1.2, 1.25, "#59774b", HANOI_SURFACE.ground);
  }

  matrix.identity();
  for (const [index, { x, y }] of PARK_TREES.entries())
    tree(
      x,
      y,
      1.25 + (index % 4) * 0.12,
      ["#557749", "#708852", "#55704a"][index % 3]!,
      HANOI_SURFACE.greenery,
    );
  for (const { x, y } of HANOI_SERVICES)
    box(x, 0.09, y, 5.5, 0.04, 4.5, "#cbb27e");

  // Lát đoạn ngõ giữa hai mặt tiền hướng tuyến đi bộ.
  matrix.makeRotationY(Math.atan2(34, -12.5)).setPosition(-52.3, 0, 111.75);
  box(0, 0.066, 0, 3.05, 0.035, 35.3, "#b3a68f");
  for (let z = -16; z <= 16; z += 2)
    box(0, 0.087, z, 3.03, 0.005, 0.022, "#998d77");

  // Bờ Tây: các đoạn ngắn nối theo đường bao nước trong snapshot.
  const shore = [
    [52.15, -48],
    [48.5, -9],
    [47.6, 12],
    [48.15, 20],
    [52.0, 34],
    [54.9, 52],
  ] as const;
  for (let i = 1; i < shore.length; i++) {
    const [x1, z1] = shore[i - 1]!;
    const [x2, z2] = shore[i]!;
    matrix
      .makeRotationY(Math.atan2(x2 - x1, z2 - z1))
      .setPosition((x1 + x2) / 2 - 0.65, 0, (z1 + z2) / 2);
    const length = Math.hypot(x2 - x1, z2 - z1);
    box(-1.2, 0.085, 0, 3.55, 0.06, length + 0.7, "#c2b494");
    box(0.46, 0.055, 0, 0.28, 0.13, length + 0.12, "#a49b82");
  }

  matrix.identity();
  for (const [i, [x, z]] of (
    [
      [47, -43],
      [45.5, -33],
      [43.8, -22],
      [43.1, -12],
      [40.8, 7],
      [40.2, 19],
      [44.0, 29],
      [47.2, 38],
      [49.6, 49],
      [126, -273],
      [136, -290],
      [160, -290],
      [157.8, -270],
      [141.5, -256],
      [130.5, -263.5],
      [211.7, -270.6],
      [214.5, -288.3],
      [58, -110],
      [63, -155],
      [74, -205],
      [95, -255],
      [125, -295],
      [188, -285],
      [212, -230],
      [218, -165],
      [216, -95],
      [204, -20],
      [190, 55],
      [172, 125],
      [154, 185],
      [126, 232],
      [88, 250],
      [58, 225],
      [54, 155],
      [56, 95],
    ] as const
  ).entries()) {
    box(x, 1.38, z, 0.26, 2.7, 0.28, "#584735");
    for (const [dx, height, dz, size] of [
      [0, 3.4, 0, 1.65],
      [-0.78, 2.89, 0.52, 1.18],
      [0.88, 3.08, -0.3, 1.29],
    ] as const) {
      const crown = new THREE.SphereGeometry(size, 8, 6)
        .scale(1, 0.71, 0.93)
        .translate(x + dx, height, z + dz);
      add(crown, ["#59774b", "#6a8550", "#81915a"][i % 3]!);
    }
  }
  for (const [x, z] of [
    [43, -16],
    [44, 25],
    [48, 43],
  ] as const) {
    box(x, 0.57, z, 0.49, 0.12, 1.8, "#75553b");
    for (const offset of [-0.65, 0.65])
      box(x, 0.34, z + offset, 0.39, 0.47, 0.11, "#625f55");
  }

  matrix.makeTranslation(TURTLE_TOWER.x, 0, TURTLE_TOWER.y);
  add(
    new THREE.CylinderGeometry(7.1, 7.7, 0.48, 20).translate(0, 0.09, 0),
    "#688252",
  );
  box(0, 0.48, 0, 5.65, 0.53, 6.7, "#afa390");
  for (const [i, w, d, base, height] of [
    [0, 4.9, 5.9, 0.7, 1.65],
    [1, 4.05, 4.9, 2.35, 1.45],
    [2, 2.83, 3.55, 3.8, 1.18],
  ] as const) {
    const y = base + height / 2;
    box(0, y, 0, w, height, d, "#d1c7b3");
    box(0, y + height / 2, 0, w + 0.34, 0.15, d + 0.34, "#9d8e7d");
    for (const side of [-1, 1]) {
      for (const distance of i === 2 ? [0] : [-0.28, 0, 0.28]) {
        const arch = "#62574a";
        const opening = i === 2 ? 0.46 : 0.59;
        box(
          distance * w,
          y - 0.14,
          side * (d / 2 + 0.014),
          opening,
          height * 0.57,
          0.028,
          arch,
        );
        box(
          side * (w / 2 + 0.014),
          y - 0.14,
          distance * d,
          0.028,
          height * 0.57,
          opening,
          arch,
        );
        add(
          new THREE.CylinderGeometry(opening / 2, opening / 2, 0.03, 10)
            .rotateX(Math.PI / 2)
            .translate(distance * w, y + 0.17, side * (d / 2 + 0.017)),
          arch,
        );
        add(
          new THREE.CylinderGeometry(opening / 2, opening / 2, 0.03, 10)
            .rotateZ(Math.PI / 2)
            .translate(side * (w / 2 + 0.017), y + 0.17, distance * d),
          arch,
        );
      }
    }
  }
  add(
    new THREE.CylinderGeometry(
      0.85,
      2.83,
      0.86,
      4,
      1,
      false,
      Math.PI / 4,
    ).translate(0, 5.4, 0),
    "#756957",
  );

  const templeRoof = (w: number, d: number, base: number, rise: number) => {
    box(0, base, 0, w, 0.18, d, "#692e27");
    add(
      new THREE.CylinderGeometry(0.43, 1, rise, 4, 1, false, Math.PI / 4)
        .scale(w / Math.SQRT2, 1, d / Math.SQRT2)
        .translate(0, base + rise / 2, 0),
      "#994b3c",
    );
    box(0, base + rise + 0.1, 0, w * 0.47, 0.24, 0.24, "#654231");
    for (const x of [-1, 1]) {
      box(x * w * 0.48, base + 0.22, d * 0.46, 0.31, 0.48, 0.31, "#85443b");
      box(x * w * 0.48, base + 0.22, -d * 0.46, 0.31, 0.48, 0.31, "#85443b");
    }
  };
  matrix.makeTranslation(NGOC_SON.x, 0, NGOC_SON.y);
  box(0, 0.2, 0, 19, 0.4, 19.2, "#a59175");
  for (const z of [-5, 4]) {
    box(0, 2.04, z, 15.8, 3.38, 7.9, "#c1a17b");
    for (const x of [-5.7, -2.85, 0, 2.85, 5.7]) {
      box(x, 1.95, z + 3.97, 2.18, 2.84, 0.1, "#5e322a");
      box(x - 1.31, 1.97, z + 4.1, 0.24, 3.4, 0.29, "#744037");
      for (const bar of [-0.6, 0, 0.6])
        box(x + bar, 2.51, z + 4.055, 0.055, 0.91, 0.045, "#be9567");
    }
    matrix.makeTranslation(NGOC_SON.x, 0, NGOC_SON.y + z);
    templeRoof(18.9, 9.25, 3.86, 2.0);
    matrix.makeTranslation(NGOC_SON.x, 0, NGOC_SON.y);
  }

  // Đình Trấn Ba ở mũi đảo phía nam, Đắc Nguyệt Lâu ở đầu cầu.
  matrix.makeTranslation(148.3, 0, -249.4);
  box(0, 0.26, 0, 8.4, 0.52, 8.3, "#afa08a");
  for (const x of [-2.8, 2.8])
    for (const z of [-2.8, 2.8]) box(x, 2.19, z, 0.38, 3.44, 0.38, "#86522f");
  templeRoof(8.1, 8, 3.9, 1.15);
  templeRoof(5.1, 5, 5.14, 1.26);

  matrix.makeRotationY(Math.PI / 2).setPosition(160.3, 0, -282.65);
  for (const x of [-2.98, 2.98]) {
    box(x, 1.82, 0, 2.04, 3.64, 3.8, "#c6bba4");
    box(x, 2.38, 1.94, 0.78, 1.65, 0.08, "#744539");
  }
  box(0, 3.39, 0, 7.83, 0.68, 3.88, "#b1a18a");
  box(0, 4.38, 0, 5.68, 1.31, 3.22, "#b9ab94");
  box(0, 4.39, 1.64, 2.42, 1.02, 0.11, "#673a2f");
  templeRoof(8.5, 4.75, 4.99, 1.14);
  templeRoof(5.45, 3.45, 6.19, 0.81);

  const { island, shore: bridgeLanding } = THE_HUC;
  const bridgeLength = Math.hypot(
    bridgeLanding.x - island.x,
    bridgeLanding.y - island.y,
  );
  const step = bridgeLength / 15;
  matrix
    .makeRotationY(
      Math.atan2(bridgeLanding.x - island.x, bridgeLanding.y - island.y),
    )
    .setPosition(island.x, 0, island.y);
  const deckAt = (t: number) => 0.2 + Math.sin(t * Math.PI) * 1.35;
  for (let i = 0; i < 15; i++) {
    const z = (i + 0.5) * step;
    const base = deckAt(i / 15);
    const next = deckAt((i + 1) / 15);
    const y = (base + next) / 2;
    const tilt = -Math.atan2(next - base, step);
    box(0, y, z, 6.8, 0.22, step + 0.045, "#a6382c", tilt);
    box(0, y + 0.13, z, 5.55, 0.08, step + 0.045, "#ae5740", tilt);
    for (const x of [-3.19, 3.19]) {
      box(x, base + 0.16, i * step, 0.25, base + 0.94, 0.26, "#8b291f");
      box(x, y + 1, z, 0.17, 0.15, step + 0.06, "#c44435", tilt);
      box(x, y + 0.43, z, 0.13, 0.11, step + 0.02, "#b8382b", tilt);
      for (const offset of [-0.25, 0, 0.25])
        box(x, y + 0.72, z + step * offset, 0.1, 0.49, 0.1, "#c14c3a");
    }
  }
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return merged;
}

function Sign({
  name,
  width,
  z,
  y,
  back,
}: {
  name: string;
  width: number;
  y: number;
  z: number;
  back?: number;
}) {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 80;
    const context = canvas.getContext("2d")!;
    context.fillStyle = back !== undefined && width > 3 ? "#722e28" : "#47372a";
    context.fillRect(0, 0, 512, 80);
    context.strokeStyle = "#e2c882";
    context.lineWidth = 3;
    context.strokeRect(5, 5, 502, 70);
    context.fillStyle = "#fff0be";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = "bold 44px Arial";
    context.fillText(name, 256, 42, 478);
    const result = new THREE.CanvasTexture(canvas);
    result.colorSpace = THREE.SRGBColorSpace;
    return result;
  }, [name, back, width]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (back === undefined ? [z] : [z, back]).map((depth, index) => (
    <mesh
      key={depth}
      position={[0, y, depth]}
      rotation-y={index === 0 ? 0 : Math.PI}
    >
      <planeGeometry args={[width, width * 0.155]} />
      <meshBasicMaterial map={texture} />
    </mesh>
  ));
}

export const HanoiDetails = memo(function HanoiDetails({
  nearbyGate,
}: {
  nearbyGate?: HanoiGate["id"];
}) {
  const geometry = useMemo(buildDetails, []);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  return (
    <>
      {geometry && (
        <mesh geometry={geometry}>
          <meshStandardMaterial vertexColors roughness={0.92} />
        </mesh>
      )}
      {HANOI_GATES.map((gate) => (
        <group
          key={gate.id}
          position={[gate.x, 0, gate.y]}
          rotation-y={THREE.MathUtils.degToRad(gate.angle)}
        >
          <Sign
            name={gate.name.toLocaleUpperCase("vi")}
            width={3.42}
            y={4.02}
            z={GATE_Z + 0.075}
            back={GATE_Z - 0.075}
          />
          <Sign
            name="Về Vườn"
            width={1.72}
            y={2.65}
            z={GATE_Z + 0.328}
            back={GATE_Z - 0.328}
          />
          {HANOI_STALLS.map((stall, vendor) => (
            <group key={stall.name} position-x={stall.x}>
              <Sign
                name={stall.name}
                width={1.96}
                y={2.23}
                z={STALL_Z + 0.959}
              />
              {nearbyGate === gate.id && (
                <group position={[0, HANOI_SURFACE.court + 0.13, STALL_Z]}>
                  <Character {...SAMPLE_LOOKS[vendor + 1]!} action="idle" />
                </group>
              )}
            </group>
          ))}
        </group>
      ))}
    </>
  );
});
