import { Suspense, useEffect, useMemo } from "react";
import { Clone, useGLTF } from "@react-three/drei";
import { DRIVING_GROUND_ASSETS } from "@avoria/assets-manifest";
import { DRIVING_GROUND, DRIVING_GROUND_OBSTACLES } from "@avoria/game-config";
import type { GameBridge } from "../bridge";
import { surfaceTextures } from "../hanoi/hanoi-surfaces";
import { StreetTrees, type StreetTreeInstance } from "../trees";
import { vehicleModelUrl } from "../vehicles";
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
  lowDetail?: boolean;
}

const { code, w, d, door } = DRIVING_GROUND;
const GATE_SIGNS: DrivingGroundSign[] = [
  {
    at: [door.x, 4.32, 109.33],
    width: 10.45,
    yaw: 0,
    title: "TRUNG TÂM SÁT HẠCH LÁI XE",
    label: "",
  },
  {
    at: [door.x, 4.32, 108.71],
    width: 10.45,
    yaw: Math.PI,
    title: "TRUNG TÂM SÁT HẠCH LÁI XE",
    label: "",
  },
  {
    at: [18, 3.66, 94.84],
    width: 5.6,
    yaw: 0,
    title: "NHÀ ĐIỀU HÀNH",
    label: "",
  },
  {
    at: [48.5, 2.42, 104.06],
    width: 2.73,
    height: 0.35,
    yaw: 0,
    title: "CHẤM ĐIỂM",
    label: "",
  },
];
const DETAIL = buildPerimeter();

export function DrivingGround({
  bridge,
  lowDetail = false,
}: DrivingGroundProps) {
  useRoomDoor(bridge, code);
  return (
    <>
      <color attach="background" args={["#b6d4dc"]} />
      <fog attach="fog" args={["#bfd2cb", 158, 235]} />
      <hemisphereLight args={["#fff3db", "#7b8b71", 2.2]} />
      <directionalLight
        position={[-32, 48, 26]}
        color="#fff0d1"
        intensity={2.35}
      />
      <mesh rotation-x={-Math.PI / 2} position={[w / 2, -0.045, d / 2]}>
        <planeGeometry args={[w + 95, d + 95]} />
        <meshStandardMaterial color="#879763" roughness={1} />
      </mesh>
      <Asphalt lowDetail={lowDetail} />
      <DrivingGroundBatch parts={DETAIL.structure} />
      <DrivingGroundBatch parts={DETAIL.paint} paint />
      <Suspense fallback={null}>
        <StreetTrees
          kind="sau"
          instances={lowDetail ? DETAIL.sau.slice(0, 5) : DETAIL.sau}
        />
        {!lowDetail && <StreetTrees kind="bang" instances={DETAIL.bang} />}
      </Suspense>
      <DrivingGroundSigns signs={GATE_SIGNS} />
      <mesh rotation-x={-Math.PI / 2} position={[door.x, 0.026, door.y]}>
        <ringGeometry args={[door.r - 0.12, door.r, 40]} />
        <meshBasicMaterial color="#b9edb8" />
      </mesh>
      <Suspense fallback={null}>
        <Facility />
      </Suspense>
      <Suspense fallback={null}>
        <ParkedVehicles />
      </Suspense>
      <DrivingCourseMarks bridge={bridge} />
    </>
  );
}

function Asphalt({ lowDetail }: { lowDetail: boolean }) {
  const maps = useMemo(() => {
    if (lowDetail) return null;
    const textures = surfaceTextures("asphalt");
    const pixels = textures.map.image.data;
    if (pixels instanceof Uint8Array) {
      for (let i = 0; i < pixels.length; i += 4) {
        for (let c = 0; c < 3; c++)
          pixels[i + c] = Math.min(255, pixels[i + c]! + 24);
      }
    }
    for (const texture of Object.values(textures))
      texture.repeat.set((w - 6) / 4, (d - 6) / 4);
    return textures;
  }, [lowDetail]);
  useEffect(
    () => () => {
      if (maps) Object.values(maps).forEach((map) => map.dispose());
    },
    [maps],
  );
  return (
    <mesh rotation-x={-Math.PI / 2} position={[w / 2, 0, d / 2]}>
      <planeGeometry args={[w - 6, d - 6]} />
      <meshStandardMaterial
        {...maps}
        color={maps ? "#f2f2f2" : "#666a6c"}
        roughness={0.94}
      />
    </mesh>
  );
}

function Facility() {
  const { scene } = useGLTF(DRIVING_GROUND_ASSETS.facility, false, true);
  const bench = useGLTF(DRIVING_GROUND_ASSETS.bench, false, true).scene;
  return (
    <>
      <Clone object={scene} />
      {[12, 18, 24].map((x) => (
        <Clone
          key={x}
          object={bench}
          position={[x, 0.02, 98]}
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
        position={[parking.x + 3.4, 0.015, 102]}
        rotation-y={Math.PI}
      />
      <Clone
        object={motorbike}
        position={[parking.x + 12.2, 0.015, 102]}
        rotation-y={Math.PI}
      />
    </>
  );
}

function buildPerimeter() {
  const structure: DrivingGroundPart[] = [];
  const paint: DrivingGroundPart[] = [];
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
  fence(1.05, 55, 107.9, Math.PI / 2);
  fence(88.95, 55, 107.9, Math.PI / 2);
  fence(45, 1.05, 87.9, 0);
  fence(19.85, 109, 37.6, 0);
  fence(70.15, 109, 37.6, 0);
  for (const x of [3, 87]) part(x, 0.085, 55, 0.27, 0.17, 104, "#a1a490");
  part(45, 0.085, 3, 84, 0.17, 0.27, "#a1a490");
  part(45, -0.011, 108.5, 10.2, 0.018, 5.6, "#555954");
  part(18, -0.004, 97, 20.1, 0.015, 5.1, "#9f9d87");
  for (let i = 0; i <= 4; i++) {
    paint.push({
      at: [67 + i * 4, 0.023, 102],
      size: [0.12, 0.016, 6],
      color: "#e2dfca",
    });
  }
  paint.push({
    at: [75, 0.024, 105],
    size: [16, 0.015, 0.12],
    color: "#e2dfca",
  });

  for (const [x, z] of [
    [5, 19],
    [5, 74],
    [30, 97],
    [60, 104],
    [85, 30],
    [85, 87],
    [44, 7],
  ]) {
    part(x!, 2.6, z!, 0.15, 5.2, 0.15, "#638076");
    part(x!, 5.12, z!, 1.45, 0.12, 0.16, "#53645e");
    for (const side of [-1, 1])
      part(x! + side * 0.65, 5.02, z!, 0.46, 0.17, 0.41, "#f0d7a4");
  }
  for (const [x, z] of [
    [38, 85],
    [84, 54],
    [7, 53],
  ]) {
    part(x!, 1.9, z!, 0.13, 3.8, 0.13, "#596b63");
    part(x! + 0.18, 3.65, z!, 0.43, 0.27, 0.29, "#394747");
  }

  const trees = (
    positions: readonly (readonly [number, number])[],
    scale: number,
  ): StreetTreeInstance[] =>
    positions.map(([x, z], i) => ({
      position: [x, 0, z],
      scale: scale * (0.9 + (i % 3) * 0.08),
      rotationY: i * 1.17,
    }));
  const sau = trees(
    [
      [1.5, 100],
      [3, 81],
      [1.8, 58],
      [88, 81],
      [88, 31],
      [8, -4],
      [51, -4],
      [87, -4],
    ],
    0.7,
  );
  const bang = trees(
    [
      [1.8, 31],
      [89, 53],
      [89, 97],
      [30, -3],
      [74, -4],
      [61, 70],
    ],
    0.67,
  );
  return { structure, paint, sau, bang };
}
