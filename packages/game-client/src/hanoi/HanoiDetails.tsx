import { Character, SAMPLE_LOOKS } from "../character";
import { StreetTrees, type StreetTreeInstance, type TreeKind } from "../trees";
import { HANOI_MODELS } from "@avoria/assets-manifest";
import { useGLTF } from "@react-three/drei";
import { memo, Suspense, useEffect, useMemo } from "react";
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
} from "@avoria/game-config";

const LAKE_TREES = [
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
] as const;

const STREET_TREES: StreetTreeInstance[] = [
  ...LAKE_TREES.map<StreetTreeInstance>(([x, z], i) => ({
    position: [x, HANOI_SURFACE.greenery, z],
    scale: 0.88 + (i % 4) * 0.06,
    rotationY: i * 2.4,
  })),
  ...PARK_TREES.map<StreetTreeInstance>(({ x, y }, i) => ({
    position: [x, HANOI_SURFACE.greenery, y],
    scale: 0.78 + (i % 4) * 0.07,
    rotationY: i * 2.4,
  })),
  ...HANOI_GATES.flatMap((g) => [
    ...COURT_PLANTERS.map<StreetTreeInstance>(({ x, z }, i) => {
      const p = courtPoint(g, x, z + 0.09);
      return {
        position: [p.x, HANOI_SURFACE.court + 0.39, p.y],
        scale: 0.36 + i * 0.025,
        rotationY: i * 2.4,
      };
    }),
    ...[-7.6, 7.6].map<StreetTreeInstance>((x, i) => {
      const p = courtPoint(g, x, GATE_Z - 1.2);
      return {
        position: [p.x, HANOI_SURFACE.ground, p.y],
        scale: 0.7 + i * 0.07,
        rotationY: i * 2.4,
      };
    }),
  ]),
];

const toTrees = (
  pts: readonly (readonly [number, number])[],
  y: number,
  base: number,
  step = 0.08,
): StreetTreeInstance[] =>
  pts.map(([x, z], i) => ({
    position: [x, y, z],
    scale: base + (i % 4) * step,
    rotationY: i * 1.9,
  }));

/** Cây từ Nông trại đưa ra trang trí vỉa hè, bãi cỏ, trước quán và tường trống Hà Nội. */
const DECOR_TREES: { kind: TreeKind; instances: StreetTreeInstance[] }[] = [
  {
    kind: "bougainvillea",
    instances: toTrees(
      [
        [-100.3, 123.5],
        [-103.7, 123.5],
        [-114.2, 122.8],
        [-118.2, 122.8],
        [-127.2, 123.0],
        [-146.0, 119.5],
        [-142.0, 119.5],
        [108.5, 255.0],
        [118.5, 254.0],
        [125.5, 254.0],
      ],
      HANOI_SURFACE.footway,
      0.85,
      0.05,
    ),
  },
  {
    kind: "banyan",
    instances: toTrees(
      [
        [-130, 110],
        [-90, 110],
        [-160, 80],
        [-60, -110],
        [10, -160],
        [80, 220],
      ],
      HANOI_SURFACE.greenery,
      0.75,
      0.06,
    ),
  },
  {
    kind: "longan",
    instances: toTrees(
      [
        [-147, 90],
        [-110, 100],
        [-100, 80],
        [-70, 120],
        [-147, 144],
        [-111, 144],
        [-80, 140],
        [-30, -120],
        [40, 30],
      ],
      HANOI_SURFACE.greenery,
      0.85,
      0.07,
    ),
  },
  {
    kind: "mango",
    instances: toTrees(
      [
        [-170, 70],
        [-140, 50],
        [-110, 70],
        [-75, 108],
        [0, -150],
        [40, 60],
        [170, 270],
      ],
      HANOI_SURFACE.greenery,
      0.88,
      0.06,
    ),
  },
  {
    kind: "bamboo",
    instances: toTrees(
      [
        [-170, 120],
        [-150, 70],
        [-120, 70],
        [-75, 72],
        [-70, -130],
        [10, -100],
        [10, 150],
        [70, 160],
        [110, 230],
        [180, 270],
      ],
      HANOI_SURFACE.greenery,
      0.85,
      0.07,
    ),
  },
  {
    kind: "banana",
    instances: toTrees(
      [
        [-165, 108],
        [-160, 118],
        [-136, 98],
        [-60, -90],
        [10, -170],
        [80, 250],
      ],
      HANOI_SURFACE.greenery,
      0.9,
      0.06,
    ),
  },
  {
    kind: "peach",
    instances: toTrees(
      [
        [-20, -130],
        [0, -170],
        [90, 240],
        [110, 300],
      ],
      HANOI_SURFACE.greenery,
      0.9,
      0.05,
    ),
  },
];

const CITY_PROPS: {
  name: keyof typeof HANOI_MODELS;
  position: [number, number, number];
  size: number;
  rotationY?: number;
}[] = [
  // Chợ Trời Hoa Sữa: 3 sạp hoa quả
  { name: "sap_hoa_qua", position: [-27.5, HANOI_SURFACE.greenery, -144.8], size: 2.35 },
  { name: "sap_hoa_qua", position: [-24.0, HANOI_SURFACE.greenery, -145.6], size: 2.35 },
  { name: "sap_hoa_qua", position: [-20.5, HANOI_SURFACE.greenery, -144.8], size: 2.35 },
  // Sạp trái cây đặt ngay cạnh Tiệm Tiện Lợi Cô Mai
  { name: "sap_hoa_qua", position: [-98.6, HANOI_SURFACE.footway, 124.2], size: 2.05 },
  // Xe nước mía bên Quán Trà Đá Bà Tư & Quán Ăn Vặt
  { name: "xe_mia", position: [-112.2, HANOI_SURFACE.footway, 123.2], size: 1.75 },
  { name: "xe_mia", position: [103.5, HANOI_SURFACE.greenery, 254.0], size: 1.75 },
  // Ghế đá công viên, quảng trường & vỉa hè phố Hàng Trống
  { name: "ghe_da", position: [135, HANOI_SURFACE.footway, 243], size: 1.65, rotationY: 0.4 },
  { name: "ghe_da", position: [145, HANOI_SURFACE.footway, 243], size: 1.65, rotationY: -0.4 },
  { name: "ghe_da", position: [145, HANOI_SURFACE.footway, 252], size: 1.65, rotationY: -2.7 },
  { name: "ghe_da", position: [135, HANOI_SURFACE.greenery, 252], size: 1.65, rotationY: 2.7 },
  { name: "ghe_da", position: [117, HANOI_SURFACE.greenery, 249], size: 1.65, rotationY: 0.5 },
  { name: "ghe_da", position: [127, HANOI_SURFACE.greenery, 249], size: 1.65, rotationY: -0.5 },
  { name: "ghe_da", position: [-120.2, HANOI_SURFACE.footway, 122.2], size: 1.65, rotationY: 0 },
  { name: "ghe_da", position: [-96.5, HANOI_SURFACE.greenery, 121.5], size: 1.65, rotationY: Math.PI },
];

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

  for (const gate of HANOI_GATES) {
    matrix
      .makeRotationY(THREE.MathUtils.degToRad(gate.angle))
      .setPosition(gate.x, 0, gate.y);
    const floor = HANOI_SURFACE.court;
    box(0, floor - 0.075, 0, COURT_WIDTH, 0.15, COURT_DEPTH, "#c5b59c");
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
  }

  matrix.identity();
  const NO_STALL = new Set(["cong_vien", "quang_truong", "nha_van_hoa", "van_phong_phuong", "khu_cau_ca", "ben_tau"]);
  for (const { code, x, y } of HANOI_SERVICES) {
    if (NO_STALL.has(code)) continue;
    box(x, 0.08, y, 4.6, 0.04, 3.8, "#cbb27e");
    if (code === "tra_da_ba_tu") {
      // Quầy vách nhà phía sau + dù che + bàn trà đá thấp, phích nước & 4 ghế nhựa
      box(x, 0.52, y + 1.45, 2.6, 0.84, 0.62, "#8a5f3b");
      box(x, 2.38, y + 1.2, 3.8, 0.14, 1.4, "#3d7a4f", -0.22);
      for (const sx of [-1.6, 1.6]) box(x + sx, 1.2, y + 1.65, 0.08, 2.2, 0.08, "#5c4a38");
      const tx = x + 2.1, tz = y - 0.15;
      add(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 6).translate(tx, 1.25, tz), "#b6bcc2");
      add(new THREE.CylinderGeometry(0.12, 1.45, 0.45, 8).translate(tx, 2.45, tz), "#3d7a4f");
      box(tx, 0.28, tz, 0.85, 0.36, 0.65, "#8a5f3b");
      add(new THREE.CylinderGeometry(0.08, 0.09, 0.28, 8).translate(tx - 0.18, 0.6, tz), "#c93b2f");
      box(tx + 0.14, 0.52, tz, 0.22, 0.12, 0.18, "#3e8b52");
      for (const [dx, dz, c] of [
        [-0.62, 0.2, "#2f6ec2"],
        [-0.62, -0.35, "#cc4238"],
        [0.62, 0.2, "#2f6ec2"],
        [0.62, -0.35, "#cc4238"],
      ] as const)
        add(new THREE.CylinderGeometry(0.16, 0.14, 0.26, 8).translate(tx + dx, 0.22, tz + dz), c);
    } else if (code === "tiem_tien_loi") {
      // Mái hiên sọc trước nhà #342 + quầy kính hàng hóa + thùng đá lạnh
      box(x, 2.45, y + 1.35, 4.2, 0.14, 1.5, "#d84c38", -0.22);
      box(x, 2.48, y + 1.35, 2.0, 0.15, 1.52, "#f0e3c7", -0.22);
      for (const sx of [-1.85, 1.85]) box(x + sx, 1.25, y + 1.65, 0.09, 2.3, 0.09, "#485258");
      box(x + 1.45, 0.5, y + 0.55, 1.55, 0.82, 0.68, "#d4c8b2");
      box(x + 1.45, 1.06, y + 0.55, 1.45, 0.34, 0.56, "#88c2d4");
      for (const [dx, c] of [[-0.4, "#e05a47"], [0, "#4f94cc"], [0.4, "#e5b83c"]] as const)
        box(x + 1.45 + dx, 1.06, y + 0.55, 0.22, 0.24, 0.2, c);
      box(x - 1.5, 0.34, y + 0.35, 0.72, 0.5, 0.48, "#2a72b5");
      box(x - 1.5, 0.61, y + 0.35, 0.76, 0.07, 0.52, "#e8edf0");
    } else if (code === "cho_troi") {
      for (const dx of [-4.2, 4.2]) box(x + dx, 1.7, y - 2.4, 0.22, 3.2, 0.22, "#6a4932");
      box(x, 3.25, y - 2.4, 9.2, 0.55, 0.3, "#b8282a");
      box(x, 3.58, y - 2.4, 9.6, 0.16, 0.48, "#7e3d28");
    } else if (code === "quan_an_vat") {
      box(x + 1.6, 2.32, y + 0.2, 2.8, 0.12, 2.0, "#d87c38", -0.1);
      for (const dx of [0.8, 2.2]) {
        box(x + dx, 0.28, y - 0.1, 0.72, 0.36, 0.72, "#8a5f3b");
        for (const dz of [-0.55, 0.55])
          add(new THREE.CylinderGeometry(0.16, 0.14, 0.26, 8).translate(x + dx, 0.22, y - 0.1 + dz), "#cc4238");
      }
    } else {
      box(x, 0.5, y + 1.35, 2.8, 0.8, 0.65, "#8a5f3b");
      box(x, 2.38, y + 1.15, 3.6, 0.14, 1.3, "#b4593e", -0.2);
      for (const sx of [-1.55, 1.55]) box(x + sx, 1.2, y + 1.55, 0.08, 2.2, 0.08, "#586268");
    }
  }

  // Lát đoạn ngõ giữa hai mặt tiền hướng tuyến đi bộ.
  matrix.identity();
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

interface LandmarkProps {
  name: keyof typeof HANOI_MODELS;
  position: [number, number, number];
  size: [number, number, number] | number;
  rotationY?: number;
  sourceRotationX?: number;
  groundNode?: string;
}

function Landmark({
  name,
  position,
  size,
  rotationY = 0,
  sourceRotationX = 0,
  groundNode,
}: LandmarkProps) {
  const { scene } = useGLTF(HANOI_MODELS[name], false, false);
  const model = useMemo(() => {
    const clone = scene.clone(true);
    clone.rotateX(sourceRotationX);
    clone.traverse((o) => {
      if (o instanceof THREE.Mesh) o.userData.camBlock = true;
    });
    return clone;
  }, [scene, sourceRotationX]);
  const bounds = useMemo(() => new THREE.Box3().setFromObject(model), [model]);
  const ground = useMemo(() => {
    const node = groundNode ? model.getObjectByName(groundNode) : model;
    return new THREE.Box3().setFromObject(node ?? model).min.y;
  }, [model, groundNode]);
  const dimensions = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const scale: [number, number, number] =
    typeof size === "number"
      ? [
          size / Math.max(dimensions.x, 1e-4),
          size / Math.max(dimensions.x, 1e-4),
          size / Math.max(dimensions.x, 1e-4),
        ]
      : [size[0] / dimensions.x, size[1] / dimensions.y, size[2] / dimensions.z];
  return (
    <group name={`hanoi:${name}`} position={position} rotation-y={rotationY}>
      <group scale={scale}>
        <group position={[-center.x, -ground, -center.z]}>
          <primitive object={model} dispose={null} />
        </group>
      </group>
    </group>
  );
}

const BRIDGE_DX = THE_HUC.shore.x - THE_HUC.island.x;
const BRIDGE_DZ = THE_HUC.shore.y - THE_HUC.island.y;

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
      <Suspense fallback={null}>
        <StreetTrees instances={STREET_TREES} />
        {DECOR_TREES.map(({ kind, instances }) => (
          <StreetTrees key={kind} kind={kind} instances={instances} />
        ))}
        {CITY_PROPS.map((prop, index) => (
          <Landmark
            key={`${prop.name}-${index}`}
            name={prop.name}
            position={prop.position}
            size={prop.size}
            rotationY={prop.rotationY}
          />
        ))}
        <Landmark
          name="thap_rua"
          position={[TURTLE_TOWER.x, 0.33, TURTLE_TOWER.y]}
          size={[5.7, 6.5, 6.7]}
        />
        <Landmark
          name="den_ngoc_son"
          position={[NGOC_SON.x, 0.055, NGOC_SON.y]}
          size={[19, 6.2, 19.2]}
        />
        <Landmark
          name="dinh_tran_ba"
          position={[148.3, 0.055, -249.4]}
          size={[8.4, 6.4, 8.3]}
        />
        <Landmark
          name="dac_nguyet_lau"
          position={[160.3, 0.055, -282.65]}
          size={[8.5, 7, 4.8]}
          rotationY={Math.PI / 2}
        />
        <Landmark
          name="cau_the_huc"
          position={[
            (THE_HUC.island.x + THE_HUC.shore.x) / 2,
            0.055,
            (THE_HUC.island.y + THE_HUC.shore.y) / 2,
          ]}
          size={[Math.hypot(BRIDGE_DX, BRIDGE_DZ), 5.394, 6.8]}
          rotationY={-Math.atan2(BRIDGE_DZ, BRIDGE_DX)}
          sourceRotationX={-Math.PI / 2}
          groundNode="deck_geometry"
        />
      </Suspense>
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
