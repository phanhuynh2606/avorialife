import { Character, SAMPLE_LOOKS } from "../character";
import { HanoiGateShops, WalkInConvenienceStore } from "./HanoiShops";
import { StreetTrees, type StreetTreeInstance, type TreeKind } from "../trees";
import { HANOI_MODELS } from "@avoria/assets-manifest";
import { useGLTF } from "@react-three/drei";
import { memo, Suspense, useEffect, useMemo } from "react";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as THREE from "three/webgpu";
import {
  CONVENIENCE_STORES,
  COURT_DEPTH,
  COURT_PLANTERS,
  COURT_WIDTH,
  GATE_Z,
  HANOI_GATES,
  HANOI_MAP,
  HANOI_OFFSET,
  HANOI_SERVICES,
  HANOI_STALLS,
  HANOI_SURFACE,
  NGOC_SON,
  PARK_TREES,
  STALL_Z,
  THE_HUC,
  TURTLE_TOWER,
  WORLD_CONFIG,
  courtPoint,
  roadWidth,
  serviceLots,
  type HanoiGate,
} from "@avoria/game-config";

const LAKE_WILLOWS = [
  [47, -43],
  [45.5, -33],
  [43.8, -22],
  [43.1, -12],
  [40.8, 7],
  [40.2, 19],
  [44.0, 29],
  [47.2, 38],
  [49.6, 49],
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

const ISLAND_TREES = [
  [126, -273],
  [136, -290],
  [160, -290],
  [157.8, -270],
  [141.5, -256],
  [130.5, -263.5],
  [211.7, -270.6],
  [214.5, -288.3],
] as const;

// Cây Sấu Hà Nội trồng dọc vườn hoa, đảo Ngọc Sơn và 4 sân cổng.
const STREET_TREES: StreetTreeInstance[] = [
  ...ISLAND_TREES.map<StreetTreeInstance>(([x, z], i) => ({
    position: [x, HANOI_SURFACE.greenery, z],
    scale: 0.9 + (i % 4) * 0.06,
    rotationY: i * 2.4,
  })),
  ...PARK_TREES.map<StreetTreeInstance>(({ x, y }, i) => ({
    position: [x, HANOI_SURFACE.greenery, y],
    scale: 0.8 + (i % 4) * 0.07,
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
        scale: 0.72 + i * 0.06,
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

/** Cây đúng phong cảnh Hà Nội & Hồ Gươm: Liễu rủ ven hồ, Phượng vĩ đỏ, Bằng lăng tím, Đa cổ thụ, Hoa giấy phố cổ. */
const DECOR_TREES: { kind: TreeKind; instances: StreetTreeInstance[] }[] = [
  {
    kind: "willow",
    instances: toTrees(LAKE_WILLOWS, HANOI_SURFACE.greenery, 0.92, 0.06),
  },
  {
    kind: "flamboyant",
    instances: toTrees(
      [
        [49, -58],
        [62, 74],
        [106, 240],
        [164, 155],
        [214, -252],
        [-72, 108],
      ],
      HANOI_SURFACE.greenery,
      0.95,
      0.06,
    ),
  },
  {
    kind: "banglang",
    instances: toTrees(
      [
        [-94, 114],
        [-118, 120],
        [-144, 104],
        [-68, -134],
        [-16, -152],
        [136, 256],
        [176, 272],
      ],
      HANOI_SURFACE.greenery,
      0.88,
      0.06,
    ),
  },
  {
    kind: "banyan",
    instances: toTrees(
      [
        [148, -264],
        [80, 232],
        [-160, 82],
      ],
      HANOI_SURFACE.greenery,
      0.82,
      0.05,
    ),
  },
  {
    kind: "bougainvillea",
    instances: toTrees(
      [
        [serviceLots.tra_da_ba_tu[0] - 2.2, serviceLots.tra_da_ba_tu[1] - 0.5],
        [serviceLots.tra_da_ba_tu[0] + 2.2, serviceLots.tra_da_ba_tu[1] - 0.5],
        [serviceLots.nha_van_hoa[0] - 2.0, serviceLots.nha_van_hoa[1] - 0.6],
        [serviceLots.quang_truong[0] - 4.0, serviceLots.quang_truong[1] - 1.0],
        [serviceLots.quang_truong[0] + 4.0, serviceLots.quang_truong[1] - 1.0],
      ],
      HANOI_SURFACE.footway,
      0.82,
      0.04,
    ),
  },
  {
    kind: "peach",
    instances: toTrees(
      [
        [134, -278],
        [152, -284],
        [118, 260],
      ],
      HANOI_SURFACE.greenery,
      0.88,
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
  // Chợ Trời Hoa Sữa: 3 sạp hoa quả đặt bám theo lô cho_troi
  { name: "sap_hoa_qua", position: [serviceLots.cho_troi[0] - 3.5, HANOI_SURFACE.greenery, serviceLots.cho_troi[1] - 2.8], size: 2.35 },
  { name: "sap_hoa_qua", position: [serviceLots.cho_troi[0], HANOI_SURFACE.greenery, serviceLots.cho_troi[1] - 3.6], size: 2.35 },
  { name: "sap_hoa_qua", position: [serviceLots.cho_troi[0] + 3.5, HANOI_SURFACE.greenery, serviceLots.cho_troi[1] - 2.8], size: 2.35 },
  // Sạp trái cây đặt ngay cạnh Tiệm Tiện Lợi Cô Mai
  { name: "sap_hoa_qua", position: [serviceLots.tiem_tien_loi[0] + 3.4, HANOI_SURFACE.footway, serviceLots.tiem_tien_loi[1] + 0.2], size: 2.05 },
  // Xe nước mía bên Quán Trà Đá Bà Tư & Quán Ăn Vặt
  { name: "xe_mia", position: [serviceLots.tra_da_ba_tu[0] + 3.2, HANOI_SURFACE.footway, serviceLots.tra_da_ba_tu[1] - 0.3], size: 1.75 },
  { name: "xe_mia", position: [serviceLots.quan_an_vat[0] - 2.5, HANOI_SURFACE.greenery, serviceLots.quan_an_vat[1] - 1.0], size: 1.75 },
  // Ghế đá công viên, quảng trường & vỉa hè phố Hàng Trống
  { name: "ghe_da", position: [serviceLots.cong_vien[0] - 4, HANOI_SURFACE.footway, serviceLots.cong_vien[1] - 3], size: 1.65, rotationY: 0.4 },
  { name: "ghe_da", position: [serviceLots.cong_vien[0] + 4, HANOI_SURFACE.footway, serviceLots.cong_vien[1] - 3], size: 1.65, rotationY: -0.4 },
  { name: "ghe_da", position: [serviceLots.quang_truong[0] - 5, HANOI_SURFACE.greenery, serviceLots.quang_truong[1] - 4], size: 1.65, rotationY: 0.5 },
  { name: "ghe_da", position: [serviceLots.quang_truong[0] + 5, HANOI_SURFACE.greenery, serviceLots.quang_truong[1] - 4], size: 1.65, rotationY: -0.5 },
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
  const NO_STALL = new Set(["cong_vien", "quang_truong", "nha_van_hoa", "van_phong_phuong", "khu_cau_ca", "ben_tau", "tiem_tien_loi"]);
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
      // Dựng bằng HanoiConvenienceStore riêng (có mặt kính, biển 24H, kệ hàng & tủ mát).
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

  // Rào chắn vàng-đen tại các giao điểm đường với ranh giới đi bộ của bản đồ (báo rõ hết khu vực).
  const minX = -HANOI_OFFSET.x;
  const maxX = WORLD_CONFIG.width - HANOI_OFFSET.x;
  const minZ = -HANOI_OFFSET.y;
  const maxZ = WORLD_CONFIG.height - HANOI_OFFSET.y;
  const placedBarriers: [number, number][] = [];
  const addBarrier = (x: number, z: number, yaw: number, w: number) => {
    if (placedBarriers.some(([px, pz]) => Math.hypot(px - x, pz - z) < 5)) return;
    placedBarriers.push([x, z]);
    matrix.makeRotationY(yaw).setPosition(x, 0, z);
    const span = Math.min(8, Math.max(2.6, w));
    const stripes = Math.max(3, Math.round(span / 0.6));
    const sw = span / stripes;
    for (let i = 0; i < stripes; i++) {
      box(-span / 2 + (i + 0.5) * sw, 0.92, 0, sw - 0.01, 0.24, 0.08, i % 2 ? "#252629" : "#e6b82e");
    }
    for (const px of [-span / 2 + 0.25, span / 2 - 0.25]) {
      box(px, 0.52, 0, 0.1, 1.04, 0.12, "#4a4e54");
      box(px, 0.08, 0, 0.26, 0.12, 0.42, "#3a3d42");
    }
  };
  for (const road of HANOI_MAP.roads) {
    const w = roadWidth(road.kind);
    for (let i = 1; i < road.line.length; i++) {
      const a = road.line[i - 1]!;
      const b = road.line[i]!;
      const edges: [number, number, number][] = [
        [minX, a.x, b.x],
        [maxX, a.x, b.x],
        [minZ, a.y, b.y],
        [maxZ, a.y, b.y],
      ];
      edges.forEach(([bound, v0, v1], idx) => {
        if ((v0 - bound) * (v1 - bound) > 0 || v0 === v1) return;
        const t = (bound - v0) / (v1 - v0);
        const ix = a.x + (b.x - a.x) * t;
        const iz = a.y + (b.y - a.y) * t;
        if (ix < minX - 1 || ix > maxX + 1 || iz < minZ - 1 || iz > maxZ + 1) return;
        const yaw = idx < 2 ? Math.PI / 2 : 0;
        addBarrier(ix, iz, yaw, w);
      });
    }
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
      {CONVENIENCE_STORES.map((store) => (
        <WalkInConvenienceStore
          key={store.id}
          store={store}
          floorY={HANOI_SURFACE.footway}
          sign={
            <Sign
              name={store.name}
              width={5.2}
              y={store.variant === "old-quarter" ? 2.93 : 3.0}
              z={store.depth / 2 + 0.27}
            />
          }
        />
      ))}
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
          <HanoiGateShops
            stalls={HANOI_STALLS}
            floorY={HANOI_SURFACE.court}
            stallZ={STALL_Z}
          />
          {HANOI_STALLS.map((stall, vendor) => (
            <group key={stall.name} position-x={stall.x}>
              <Sign
                name={stall.name}
                width={2.02}
                y={HANOI_SURFACE.court + 2.45}
                z={STALL_Z + 0.96}
              />
              {nearbyGate === gate.id && (
                <group position={[0, HANOI_SURFACE.court + 0.13, STALL_Z + 1.85]}>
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
