import { Suspense } from "react";
import { Clone, useGLTF } from "@react-three/drei";
import { DRIVING_GROUND_ASSETS } from "@avoria/assets-manifest";
import {
  DRIVING_B_RAMP,
  DRIVING_CHECK_IN,
  drivingRampHeight,
  DRIVING_GROUND,
  DRIVING_GROUND_OBSTACLES,
  DRIVING_LOBBY_EXIT,
  INTERIORS,
  drivingFences,
  DRIVING_PRECINCTS,
  DRIVING_RECEPTION_OFFSET,
  DRIVING_STATIONS,
} from "@avoria/game-config";
import type { GameBridge } from "../bridge";
import { StreetTrees, type StreetTreeInstance } from "../trees";
import { vehicleModelUrl } from "../vehicles";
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

interface DrivingGroundProps {
  bridge: GameBridge;
  code?: string;
  lowDetail?: boolean;
}

const { door } = DRIVING_GROUND;
const OFFSET = DRIVING_RECEPTION_OFFSET;
const GATE_SIGNS: DrivingGroundSign[] = [
  {
    at: [door.x, 4.32, 138.33],
    width: 10.45,
    yaw: 0,
    title: "TRUNG TÂM SÁT HẠCH LÁI XE",
    label: "",
  },
  {
    at: [door.x, 4.32, 137.71],
    width: 10.45,
    yaw: Math.PI,
    title: "TRUNG TÂM SÁT HẠCH LÁI XE",
    label: "",
  },
  {
    at: [135, 3.66, 123.84],
    width: 5.6,
    yaw: 0,
    title: "NHÀ ĐIỀU HÀNH",
    label: "",
  },
  {
    at: [165.5, 2.42, 133.06],
    width: 2.73,
    height: 0.35,
    yaw: 0,
    title: "CHẤM ĐIỂM",
    label: "",
  },
];
const LOBBY_DETAIL = buildPerimeter();
const A1_DETAIL = buildPerimeter("A1");
const B_DETAIL = buildPerimeter("B");
const EMPTY_COURSES = [] as const;

export function DrivingGround({
  bridge,
  lowDetail = false,
  code = DRIVING_GROUND.code,
}: DrivingGroundProps) {
  const def = INTERIORS[code];
  const bYard = def?.kind === DRIVING_GROUND.kind && def.yard === "B";
  useRoomDoor(bridge, code, bYard ? drivingRampHeight : true);
  if (def?.kind !== DRIVING_GROUND.kind) return null;
  const { x, y, w, h } = def.bounds;
  const lobby = code === DRIVING_GROUND.code;
  const detail = lobby
    ? LOBBY_DETAIL
    : def.yard === "A1"
      ? A1_DETAIL
      : def.yard === "B"
        ? B_DETAIL
        : undefined;
  const markers = lobby
    ? [door, DRIVING_CHECK_IN, DRIVING_LOBBY_EXIT]
    : def.yard
      ? [
          def.door,
          DRIVING_STATIONS[def.yard].pickup,
          DRIVING_STATIONS[def.yard].return,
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
      {lobby && (
        <Suspense fallback={null}>
          <TheoryRoof />
        </Suspense>
      )}
      {lobby ? (
        <>
          <DrivingGroundRoads
            lobby
            courses={EMPTY_COURSES}
            lowDetail={lowDetail}
          />
          <Suspense fallback={null}>
            <Facility />
            <ParkedVehicles />
          </Suspense>
        </>
      ) : (
        <>
          <DrivingCourseMarks
            bridge={bridge}
            yard={def.yard}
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

function TheoryRoof() {
  const { scene } = useGLTF(DRIVING_GROUND_ASSETS.shelter, false, true);
  return (
    <>
      {Object.values(DRIVING_STATIONS).map(({ theory }) => (
        <Clone
          key={theory.x}
          object={scene}
          position={[theory.x, 0, theory.y]}
          scale={[1.61, 1, 1.61]}
        />
      ))}
    </>
  );
}

function Facility() {
  const { scene } = useGLTF(DRIVING_GROUND_ASSETS.facility, false, true);
  const bench = useGLTF(DRIVING_GROUND_ASSETS.bench, false, true).scene;
  return (
    <>
      <Clone object={scene} position={[OFFSET.x, 0, OFFSET.y]} />
      {[12, 18, 24].map((x) => (
        <Clone
          key={x}
          object={bench}
          position={[x + OFFSET.x, 0.02, 98 + OFFSET.y]}
          rotation-y={Math.PI}
        />
      ))}
    </>
  );
}

function ParkedVehicles() {
  const hatchback = useGLTF(vehicleModelUrl("car")).scene;
  const motorbike = useGLTF(vehicleModelUrl("motorbike")).scene;
  const parking = DRIVING_GROUND_OBSTACLES.parkedCars;
  return (
    <>
      <Clone
        object={hatchback}
        position={[parking.x + 3.4, 0.015, parking.y + 3]}
        rotation-y={Math.PI}
      />
      <Clone
        object={motorbike}
        position={[parking.x + 12.2, 0.015, parking.y + 3]}
        rotation-y={Math.PI}
      />
    </>
  );
}

function buildPerimeter(yard?: "A1" | "B") {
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
    sign(DRIVING_CHECK_IN.x, DRIVING_CHECK_IN.y - 1.8, "QUẦY CHECK-IN", 4.8);
    sign(DRIVING_LOBBY_EXIT.x, 112.45, "LỐI RA SÂN", 7.4, 3.6);
    part(162, 3.25, 112, 7.8, 0.22, 0.23, "#5c746b");
    part(
      DRIVING_CHECK_IN.x,
      0.56,
      DRIVING_CHECK_IN.y - 1.1,
      3.25,
      1.12,
      0.88,
      "#a18551",
    );
    part(
      DRIVING_CHECK_IN.x,
      1.155,
      DRIVING_CHECK_IN.y - 1.1,
      3.45,
      0.09,
      1.08,
      "#59665c",
    );
  }
  for (const tier of ["A1", "B"] as const) {
    const { gate } = DRIVING_PRECINCTS[tier];
    const { theory, pickup, return: parking } = DRIVING_STATIONS[tier];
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
      sign(parking.x, parking.y - 2.65, "TRẢ XE", 4.3, 1.6);
      for (const side of [-1, 1])
        paint.push({
          at: [parking.x + side * 2.4, 0.024, parking.y],
          size: [0.11, 0.012, 5.3],
          color: "#e2dfca",
        });
      continue;
    }
    part(theory.x, 0.015, theory.y, 11, 0.03, 7, "#ae9d80");
    part(theory.x, 1.12, theory.y - 3.48, 11, 2.24, 0.2, "#d6bc97");
    for (const side of [-1, 1]) {
      part(theory.x + side * 5.44, 0.68, theory.y, 0.18, 1.36, 7, "#d6bc97");
      for (const row of [-1, 1]) {
        const x = theory.x + side * 3.35;
        const z = theory.y + row * 1.48;
        part(x, 0.77, z - 0.35, 1.64, 0.12, 0.8, "#a87146");
        for (const leg of [-1, 1])
          part(x + leg * 0.68, 0.37, z - 0.35, 0.09, 0.74, 0.65, "#435c5c");
        part(x, 0.4, z + 0.47, 0.47, 0.13, 0.47, "#6d805f");
        part(x, 0.62, z + 0.68, 0.47, 0.51, 0.09, "#6d805f");
      }
    }
    part(theory.x, 0.78, theory.y - 0.95, 1.52, 0.14, 0.8, "#a87146");
    part(theory.x, 0.38, theory.y - 0.95, 1.38, 0.69, 0.55, "#435c5c");
    part(theory.x, 0.42, theory.y, 0.47, 0.12, 0.47, "#6d805f");
    part(theory.x, 0.22, theory.y, 0.34, 0.44, 0.34, "#435c5c");
    sign(theory.x, theory.y - 3.33, `PHÒNG THI LÝ THUYẾT ${tier}`, 8.75, 2.03);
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
  const sau = trees(
    [
      [97, 50],
      [97, 82],
      [160, 39],
      [161, 76],
      [170, 13],
      [226, 27],
      [222, 87],
      [270, 18],
      [270, 63],
      [208, 139],
    ],
    0.83,
  );
  const bang = trees(
    [
      [101, 32],
      [158, 60],
      [166, 93],
      [172, 55],
      [268, 103],
      [250, 85],
      [220, 134],
      [120, 136],
      [115, 101],
    ],
    0.74,
  );
  return { structure, paint, sau, bang, signs };
}
