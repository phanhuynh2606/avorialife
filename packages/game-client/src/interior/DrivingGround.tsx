import { Suspense } from "react";
import { Clone, useGLTF } from "@react-three/drei";
import { DRIVING_GROUND_ASSETS } from "@avoria/assets-manifest";
import {
  DRIVING_B_RAMP,
  DRIVING_CHECK_IN,
  drivingRampHeight,
  DRIVING_GROUND,
  DRIVING_LOBBY_BUILDING,
  DRIVING_LOBBY_WALLS,
  DRIVING_FORMER_B,
  DRIVING_FORMER_B_RETURN,
  drivingBIslandBlocks,
  DRIVING_FORMER_B_ISLANDS,
  DRIVING_LOBBY_EXIT,
  INTERIORS,
  drivingFences,
  DRIVING_PRECINCTS,
  DRIVING_STATIONS,
} from "@avoria/game-config";
import type { GameBridge } from "../bridge";
import { StreetTrees, type StreetTreeInstance } from "../trees";
import { DrivingGroundRoads } from "./DrivingGroundRoads";
import { DrivingCourseMarks } from "./DrivingCourseMarks";
import {
  DrivingGroundBatch,
  type DrivingGroundPart,
} from "./DrivingGroundBatch";
import {
  DrivingGroundSigns,
  type DrivingGroundSign,
} from "./DrivingGroundSigns";
import { useRoomDoor } from "./shell";
import { NpcModel } from "../npcs";

interface DrivingGroundProps {
  bridge: GameBridge;
  code?: string;
  lowDetail?: boolean;
  cutaway?: boolean;
}

const { door } = DRIVING_GROUND;
// Ô chữ tỉ lệ ~3,6:1, giữ biển gần tỉ lệ đó để chữ không bị kéo bè.
const GATE_SIGNS: DrivingGroundSign[] = [
  {
    at: [door.x, 4.32, 138.33],
    width: 5.2,
    height: 1.2,
    yaw: 0,
    title: "TRUNG TÂM SÁT HẠCH LÁI XE",
    label: "",
  },
  {
    at: [door.x, 4.32, 137.71],
    width: 5.2,
    height: 1.2,
    yaw: Math.PI,
    title: "TRUNG TÂM SÁT HẠCH LÁI XE",
    label: "",
  },
];
const LOBBY_DETAIL = buildPerimeter();
const A1_DETAIL = buildPerimeter("A1");
const B_DETAIL = buildPerimeter("B");
const FORMER_B_DETAIL = buildPerimeter("B", true);
const EMPTY_COURSES = [] as const;

export function DrivingGround({
  bridge,
  lowDetail = false,
  code = DRIVING_GROUND.code,
  cutaway = false,
}: DrivingGroundProps) {
  const def = INTERIORS[code];
  const bYard = def?.kind === DRIVING_GROUND.kind && def.yard === "B";
  useRoomDoor(bridge, code, bYard ? drivingRampHeight : true);
  if (def?.kind !== DRIVING_GROUND.kind) return null;
  const { x, y, w, h } = def.bounds;
  const lobby = code === DRIVING_GROUND.code;
  const formerB = code === DRIVING_FORMER_B.code;
  const detail = lobby
    ? LOBBY_DETAIL
    : def.yard === "A1"
      ? A1_DETAIL
      : def.yard === "B"
        ? formerB
          ? FORMER_B_DETAIL
          : B_DETAIL
        : undefined;
  const markers = lobby
    ? [door, DRIVING_CHECK_IN, DRIVING_LOBBY_EXIT]
    : def.yard
      ? [
          def.door,
          DRIVING_STATIONS[def.yard].pickup,
          formerB ? DRIVING_FORMER_B_RETURN : DRIVING_STATIONS[def.yard].return,
        ]
      : [def.door];
  return (
    <>
      <color attach="background" args={["#b6d4dc"]} />
      <fog attach="fog" args={["#bfd2cb", 175, 270]} />
      <hemisphereLight args={["#fff3db", "#7b8b71", 2.2]} />
      <directionalLight
        position={[-32, 48, 26]}
        color="#fff0d1"
        intensity={2.35}
      />
      <mesh rotation-x={-Math.PI / 2} position={[x + w / 2, -0.045, y + h / 2]}>
        <planeGeometry args={[w + 42, h + 42]} />
        <meshStandardMaterial color="#809751" roughness={1} />
      </mesh>
      {detail && (
        <>
          <DrivingGroundBatch parts={detail.structure} />
          <DrivingGroundBatch parts={detail.paint} paint />
          {lobby && !cutaway && (
            <mesh position={[162, 4.37, 124.5]}>
              <boxGeometry args={[34.65, 0.22, 15.6]} />
              <meshStandardMaterial color="#d9c6a7" />
            </mesh>
          )}
          <Suspense fallback={null}>
            <StreetTrees
              kind="sau"
              instances={lowDetail ? detail.sau.slice(0, 5) : detail.sau}
            />
            {!lowDetail && <StreetTrees kind="bang" instances={detail.bang} />}
          </Suspense>
          <DrivingGroundSigns
            signs={lobby ? [...GATE_SIGNS, ...detail.signs] : detail.signs}
          />
        </>
      )}
      {markers.map((door) => (
        <mesh
          key={door.x + "/" + door.y}
          rotation-x={-Math.PI / 2}
          position={[door.x, 0.026, door.y]}
        >
          <ringGeometry args={[door.r - 0.12, door.r, 40]} />
          <meshBasicMaterial color="#b9edb8" />
        </mesh>
      ))}
      {lobby ? (
        <>
          <DrivingGroundRoads
            lobby
            courses={EMPTY_COURSES}
            lowDetail={lowDetail}
          />
          <Suspense fallback={null}>
            <LobbyRoof cutaway={cutaway} />
            {/* Cán bộ đứng sau quầy, quay mặt ra sảnh. */}
            <group position={[156.5, 0, 126.95]}>
              <NpcModel code="npc_chi_lan" />
            </group>
          </Suspense>
        </>
      ) : (
        <>
          <DrivingCourseMarks
            bridge={bridge}
            yard={def.yard}
            formerB={formerB}
            lowDetail={lowDetail}
          />
          {def.yard && (
            <Suspense fallback={null}>
              <YardProps yard={def.yard} />
            </Suspense>
          )}
        </>
      )}
    </>
  );
}

function YardProps({ yard }: { yard: "A1" | "B" }) {
  const shelter = useGLTF(DRIVING_GROUND_ASSETS.shelter, false, true).scene;
  const bench = useGLTF(DRIVING_GROUND_ASSETS.bench, false, true).scene;
  const { gate } = DRIVING_PRECINCTS[yard];
  return (
    <>
      <Clone object={shelter} position={[gate.x + 9, 0, gate.y - 3.5]} />
      <Clone object={bench} position={[gate.x + 9, 0, gate.y - 4.7]} />
      {yard === "B" && <BridgeRamp />}
    </>
  );
}

function BridgeRamp() {
  const ramp = useGLTF(DRIVING_GROUND_ASSETS.ramp, false, true).scene;
  return (
    <Clone
      object={ramp}
      position={[DRIVING_B_RAMP.x, 0.004, DRIVING_B_RAMP.y]}
    />
  );
}

function LobbyRoof({ cutaway }: { cutaway: boolean }) {
  const shelter = useGLTF(DRIVING_GROUND_ASSETS.shelter, false, true).scene;
  const bench = useGLTF(DRIVING_GROUND_ASSETS.bench, false, true).scene;
  const { x, y, w, h } = DRIVING_LOBBY_BUILDING;
  const ridge = 6.4;
  return (
    <>
      {!cutaway && (
        <group position={[x + w / 2, ridge, y + h / 2]}>
          {[-1, 1].map((side) => (
            <mesh
              key={side}
              position={[0, -0.87, side * 3.9]}
              rotation-x={side * 0.22}
            >
              <boxGeometry args={[w + 1.4, 0.22, 8.35]} />
              <meshStandardMaterial color="#3e6661" />
            </mesh>
          ))}
          <mesh>
            <boxGeometry args={[w + 1.45, 0.19, 0.26]} />
            <meshStandardMaterial color="#32564f" />
          </mesh>
        </group>
      )}
      <Clone
        object={shelter}
        position={[162, 0, 114.6]}
        scale={[1.6, 1, 0.66]}
      />
      {[-1, 1].map((side) => (
        <Clone
          key={side}
          object={bench}
          position={[162 + side * 4.3, 0.015, 114.7]}
        />
      ))}
    </>
  );
}

function buildPerimeter(yard?: "A1" | "B", formerB = false) {
  const structure: DrivingGroundPart[] = [];
  const paint: DrivingGroundPart[] = [];
  const signs: DrivingGroundSign[] = [];
  const part = (
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    color: string,
    yaw = 0,
  ) =>
    structure.push({ at: [x, y, z], size: [width, height, depth], color, yaw });
  const fence = (x: number, z: number, span: number, yaw: number) => {
    const run = (
      along: number,
      y: number,
      width: number,
      height: number,
      depth: number,
      color: string,
    ) =>
      part(
        x + along * Math.cos(yaw),
        y,
        z - along * Math.sin(yaw),
        width,
        height,
        depth,
        color,
        yaw,
      );
    run(0, 0.11, span, 0.22, 0.39, "#b8b19c");
    for (const y of [0.45, 1.48]) run(0, y, span, 0.075, 0.055, "#53685d");
    const count = Math.ceil(span / 0.62);
    for (let i = 0; i <= count; i++) {
      const post = i % 6 === 0 || i === count;
      run(
        (i / count - 0.5) * span,
        post ? 0.88 : 0.95,
        post ? 0.13 : 0.035,
        post ? 1.77 : 1.13,
        post ? 0.15 : 0.045,
        post ? "#45594e" : "#768a74",
      );
    }
  };
  const area = DRIVING_PRECINCTS[yard ?? "reception"];
  for (const { x, y, w, h } of drivingFences(area))
    fence(x + w / 2, y + h / 2, Math.max(w, h), w > h ? 0 : Math.PI / 2);
  const sign = (
    x: number,
    z: number,
    title: string,
    width = 4.8,
    height = 2.25,
  ) => signs.push({ at: [x, height, z], yaw: 0, width, title, label: "" });

  if (!yard) {
    const building = DRIVING_LOBBY_BUILDING;
    part(
      building.x + building.w / 2,
      -0.011,
      building.y + building.h / 2,
      building.w,
      0.054,
      building.h,
      "#d0ba96",
    );
    for (let i = 1; i < building.w; i++)
      paint.push({
        at: [building.x + i, 0.018, building.y + building.h / 2],
        size: [0.018, 0.006, building.h],
        color: "#ad9b7e",
      });
    for (let i = 1; i < building.h; i++)
      paint.push({
        at: [building.x + building.w / 2, 0.018, building.y + i],
        size: [building.w, 0.006, 0.018],
        color: "#ad9b7e",
      });
    for (const wall of DRIVING_LOBBY_WALLS) {
      const x = wall.x + wall.w / 2;
      const z = wall.y + wall.h / 2;
      const exterior = wall.y !== 125.8;
      const height = exterior ? 4.38 : 2.85;
      part(x, height / 2, z, wall.w, height, wall.h, "#e5cfac");
      part(x, 0.22, z, wall.w + 0.04, 0.44, wall.h + 0.04, "#7d9a8d");
      if (!exterior || wall.w < 6) continue;
      const facade = wall.y < 120 ? wall.y : wall.y + wall.h;
      for (const dx of [-4.8, 0, 4.8]) {
        part(x + dx, 2.3, facade, 3.4, 1.35, 0.1, "#476d66");
        part(x + dx, 2.3, facade, 3.13, 1.13, 0.12, "#a9c9bc");
        part(x + dx, 2.3, facade, 0.08, 1.25, 0.14, "#476d66");
      }
    }
    for (const z of [117.13, 131.85]) {
      part(162, 3.64, z, 4, 1.49, 0.28, "#e5cfac");
      part(162, 2.94, z, 4.35, 0.2, 0.44, "#52786c");
      for (const x of [160, 164]) part(x, 1.48, z, 0.19, 2.96, 0.34, "#52786c");
    }

    for (const x of [157, 167]) part(x, 2.2, 138, 0.48, 4.4, 0.5, "#667f72");
    part(162, 4.14, 138, 10.5, 0.6, 0.46, "#667f72");
    // Biển cao 0,66 m: rộng ~2,35 m giữ đúng tỉ lệ ô chữ, không kéo giãn chữ.
    sign(162, 132.08, "NHÀ ĐIỀU HÀNH", 2.8, 3.55);
    sign(162, 117.38, "LỐI RA SÂN", 2.35, 3.35);
    sign(157.7, 115.4, "KHU CHỜ", 2, 2.45);
    sign(DRIVING_CHECK_IN.x - 2.5, 127.65, "QUẦY CHECK-IN", 2.35, 2.2);
    part(156.5, 0.56, 127.6, 4.4, 1.12, 0.83, "#a18551");
    part(156.5, 1.155, 127.6, 4.59, 0.09, 1.06, "#59665c");
    part(155.4, 1.4, 127.53, 0.63, 0.4, 0.08, "#344a4b");
    // Đồ trên quầy: chồng hồ sơ, khay giấy, bảng số thứ tự.
    part(157.3, 1.23, 127.75, 0.32, 0.06, 0.24, "#f1ead8");
    part(157.3, 1.27, 127.75, 0.3, 0.03, 0.22, "#d9c9a3");
    part(158.1, 1.22, 127.8, 0.42, 0.04, 0.3, "#3c5a63");
    part(154.7, 1.33, 127.62, 0.5, 0.28, 0.06, "#1f2b2c");
    part(154.7, 1.34, 127.66, 0.4, 0.14, 0.02, "#e0553c");
  }
  for (const tier of ["A1", "B"] as const) {
    const { gate } = DRIVING_PRECINCTS[tier];
    const { theory, pickup, return: currentParking } = DRIVING_STATIONS[tier];
    const parking = formerB ? DRIVING_FORMER_B_RETURN : currentParking;
    if (yard && yard !== tier) continue;
    if (yard) {
      for (const side of [-1, 1]) {
        part(
          gate.x + (side * gate.width) / 2,
          1.75,
          gate.y,
          0.48,
          3.5,
          0.48,
          "#86775e",
        );
      }
      part(gate.x, 3.32, gate.y, gate.width, 0.27, 0.38, "#506f67");
      sign(gate.x, gate.y + 0.22, `SÂN SÁT HẠCH HẠNG ${tier}`, 7.75, 3.45);

      sign(pickup.x + 4, pickup.y, "NHẬN XE", 3.2, 1.9);
      sign(gate.x + 7, gate.y - 2.3, "KHU CHỜ", 3.4, 1.9);
      if (tier === "B" && !formerB) {
        signs.push({
          at: [parking.x - 3.9, 1.55, parking.y - 0.35],
          yaw: Math.PI,
          width: 3.1,
          title: "TRẢ XE",
          label: "",
        });
        for (let row = 0; row < 4; row++)
          part(
            parking.x + 2.45 + row * 0.59,
            -0.035,
            parking.y + 1.2,
            0.47,
            0.04,
            1.36,
            "#c7ba9f",
          );
      } else {
        sign(parking.x, parking.y - 2.65, "TRẢ XE", 4.3, 1.6);
      }
      for (const side of [-1, 1])
        paint.push({
          at: [parking.x + side * 2.4, 0.024, parking.y],
          size: [0.11, 0.012, 5.3],
          color: "#e2dfca",
        });
      continue;
    }
    for (const side of [-1, 1]) {
      for (const row of [-1, 1]) {
        const x = theory.x + side * 3.35;
        const z = theory.y + row * 1.48;
        part(x, 0.77, z - 0.35, 1.64, 0.12, 0.8, "#a87146");
        for (const leg of [-1, 1])
          part(x + leg * 0.68, 0.37, z - 0.35, 0.09, 0.74, 0.65, "#435c5c");
        part(x, 0.4, z + 0.47, 0.47, 0.13, 0.47, "#6d805f");
        part(x, 0.22, z + 0.47, 0.34, 0.4, 0.34, "#435c5c");
        part(x, 0.62, z + 0.68, 0.47, 0.51, 0.09, "#6d805f");
        part(x, 0.9, z - 0.55, 0.08, 0.2, 0.08, "#30484b");
        part(x, 0.84, z - 0.55, 0.26, 0.04, 0.17, "#30484b");
        part(x, 1.12, z - 0.55, 0.64, 0.39, 0.07, "#30484b");
        part(x, 1.13, z - 0.505, 0.55, 0.3, 0.025, "#759aa5");
        part(x, 0.855, z - 0.23, 0.44, 0.035, 0.15, "#4e625f");
      }
    }
    part(theory.x, 0.78, theory.y - 1.55, 1.52, 0.14, 0.8, "#a87146");
    part(theory.x, 0.38, theory.y - 1.55, 1.38, 0.69, 0.55, "#435c5c");
    part(theory.x, 1.12, theory.y - 1.77, 0.64, 0.39, 0.07, "#30484b");
    part(theory.x, 1.13, theory.y - 1.725, 0.55, 0.3, 0.025, "#759aa5");
    part(theory.x, 0.9, theory.y - 1.77, 0.08, 0.2, 0.08, "#30484b");
    part(theory.x, 0.855, theory.y - 1.43, 0.44, 0.035, 0.15, "#4e625f");
    part(theory.x, 0.42, theory.y, 0.47, 0.12, 0.47, "#6d805f");
    part(theory.x, 0.22, theory.y, 0.34, 0.44, 0.34, "#435c5c");
    sign(theory.x, 117.46, `PHÒNG THI LÝ THUYẾT ${tier}`, 7.2, 2.65);
  }
  for (const [x, z] of [
    [104, 85],
    [178, 110],
    [149, 134],
    [196, 126],
    [179, 34],
    [244, 55],
    [150, 39],
  ] as const) {
    if (x < area.x || x > area.x + area.w || z < area.y || z > area.y + area.h)
      continue;
    part(x, 2.6, z, 0.15, 5.2, 0.15, "#638076");
    part(x, 5.12, z, 1.45, 0.12, 0.16, "#53645e");
    for (const side of [-1, 1])
      part(x + side * 0.65, 5.02, z, 0.46, 0.17, 0.41, "#f0d7a4");
  }

  const trees = (
    positions: readonly (readonly [number, number])[],
    scale: number,
  ): StreetTreeInstance[] =>
    positions
      .filter(
        ([x, z]) =>
          x >= area.x - 9 &&
          x <= area.x + area.w + 9 &&
          z >= area.y - 9 &&
          z <= area.y + area.h + 9,
      )
      .map(([x, z], i) => ({
        position: [x, 0, z],
        scale: scale * (0.9 + (i % 3) * 0.08),
        rotationY: i * 1.17,
      }));
  const perimeter: [number, number][] = [];
  const spacing = yard === "B" ? 13 : 7;
  for (let x = area.x + 2; x < area.x + area.w; x += spacing) {
    if (yard || Math.abs(x - 162) > 8) perimeter.push([x, area.y - 3]);
    if (Math.abs(x - area.gate.x) > 7) perimeter.push([x, area.y + area.h + 3]);
  }
  for (let z = area.y + 4; z < area.y + area.h; z += spacing)
    perimeter.push([area.x - 3, z], [area.x + area.w + 3, z]);
  if (!yard) {
    for (const x of [128, 136, 141, 184, 191, 199, 205])
      perimeter.push([x, 127], [x - 2, 115]);
  }
  const islandTrees: [number, number][] = [];
  if (yard === "B" && formerB)
    for (const { x, y, w, h } of DRIVING_FORMER_B_ISLANDS)
      for (let z = y + 4; w >= 6 && z < y + h - 2; z += 7)
        for (let dx = 3; dx < w - 2; dx += 8) islandTrees.push([x + dx, z]);
  if (yard === "B" && !formerB)
    for (const [x, z] of [
      [190, 27],
      [196, 44],
      [210, 49],
      [230, 33],
      [240, 37],
      [249, 50],
      [189, 76],
      [191, 89],
      [209, 70],
      [209, 86],
      [228, 76],
      [237, 87],
      [248, 88],
      [250, 67],
    ] as const)
      if (drivingBIslandBlocks({ x, y: z }, 0)) islandTrees.push([x, z]);
  const sau = trees(
    [...islandTrees, ...perimeter.filter((_, i) => i % 2 === 0)],
    0.76,
  );
  const bang = trees(
    perimeter.filter((_, i) => i % 2 > 0),
    0.73,
  );
  return { structure, paint, sau, bang, signs };
}
