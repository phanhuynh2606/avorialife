"use client";

import { OrbitControls } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { memo, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import * as THREE from "three/webgpu";
import { BaTuHousePreview, GameHallPlacementContext, HanoiFlagMapContext, HanoiGeometry } from "@avoria/game-client";
import { createHanoiRoadNames, indexHanoiStreets, type HanoiMap } from "@avoria/game-config";
import { HanoiStreetLabels } from "../../../components/HanoiStreetLabels";
import { HanoiDetails } from "./HanoiDetails";
import { ReferenceControls, SatelliteOverlay } from "./HanoiReference";
import { isPedestrianPath, roadWidth } from "./hanoi-roads";
import {
  BA_TU_HOUSE,
  LAB_GAME_HALL,
  NAM_HUONG_VISITOR_ENTRY,
  baTuHousePoint,
  createPreviewWalk,
  hanoiAccess,
  planHanoiPreview,
} from "./hanoi-planning";
import { HanoiWalker } from "./HanoiWalker";
import { HanoiPerimeter } from "./HanoiPerimeter";
import { NamHuongEntrance } from "./NamHuongEntrance";
import {
  HANOI_GATES,
  HANOI_SERVICES,
  HANOI_SURFACE,
  NGOC_SON,
  THE_HUC,
  TURTLE_TOWER,
  courtPoint,
  gateCourt,
  gateSpawn,
  hanoiFootHeight,
  type HanoiGate,
} from "./hanoi-layout";
import {
  HANOI_LAKE,
  type Point,
  type Polygon,
} from "./hanoi-walk";
import styles from "./hanoi.module.css";

const source = "/maps/hanoi-preview.json";
// Keep both Ngách 4 signs out of Ngõ 23 and the new turn toward #299.
const ALLEY_SIGN_POSITIONS = {
  782: [{ x: 106.4, y: 339.2 }, { x: 113.13, y: 333.65 }],
} as const;
const overviewCamera = {
  position: [380, 760, 650] as [number, number, number],
  near: 8,
  far: 1700,
  fov: 48,
};
// Sân dùng cùng mặt bằng với lối vào đã kiểm tra. Mặt lát nằm dưới đường và vỉa hè.
const entranceCourts = hanoiAccess.courts.map(({ outline, holes }) => {
  const vertices = (ring: typeof outline) => ring.map(({ x, y }) => new THREE.Vector2(x, -y));
  const shape = new THREE.Shape(vertices(outline));
  shape.holes = holes.map((ring) => new THREE.Path(vertices(ring)));
  return shape;
});
const destinations = [
  { ...HANOI_LAKE, name: "Bờ Tây Hồ Gươm", code: "lake" },
  { x: 156, y: -283, name: "Cổng đảo Ngọc", code: "ngoc-son-gate" },
  { ...THE_HUC.viewpoint, name: "Đầu cầu Thê Húc", code: "the-huc" },
  ...HANOI_SERVICES,
];
const courtViewAnchors = [
  { id: "court-north", name: "Ngõ bổ sung phía Bắc", x: 0, y: -455 },
  { id: "court-west", name: "Ngõ bổ sung phía Tây", x: -150, y: -260 },
  { id: "court-east", name: "Ngõ bổ sung phía Đông", x: 412, y: -115 },
  { id: "court-south", name: "Ngõ bổ sung phía Nam", x: 165, y: 373 },
];
const courtViews = courtViewAnchors.flatMap(({ id, name, x, y }) => {
  const segments = hanoiAccess.courtLanes.flatMap(({ line }) =>
    line.slice(1).map((end, i) => {
      const start = line[i]!;
      const length = Math.hypot(end.x - start.x, end.y - start.y);
      const distance = Math.hypot((start.x + end.x) / 2 - x, (start.y + end.y) / 2 - y);
      return { start, end, length, distance };
    }),
  );
  const segment = segments.filter(({ length }) => length >= 13)
    .sort((a, b) => a.distance - b.distance)[0];
  if (!segment) return [];
  const { start, end } = segment;
  const point = (t: number) => ({ x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t });
  return [{ id, name, start: point(0.6), eye: point(0.12) }];
});
const streetViews = [
  {
    id: "nam-huong-entrance",
    name: "Lối vào Đình Nam Hương",
    start: NAM_HUONG_VISITOR_ENTRY.pathJoin,
    eye: { x: -27.41, y: -79.64 },
  },
  {
    id: "street",
    name: "Dãy phố",
    start: { x: -51, y: 111.25 },
    eye: { x: -59, y: 114.16 },
  },
  { id: "shore", name: "Ven hồ", start: HANOI_LAKE, eye: { x: 37.9, y: 2.9 } },
  // trước Cửa Hàng Xe Chú Bảy (lô BIKE_SHOP_LOT_ID), camera ngoài lòng đường nhìn vào kiosk
  // mỗi mẫu bộ nhà ống img2threejs 1 lô (HanoiPropsLayer: kitLots)
  { id: "kit-phap", name: "Nhà Pháp vàng", start: { x: -78.4, y: -416.2 }, eye: { x: -81.3, y: -420.3 } },
  { id: "kit-go", name: "Nhà gỗ xanh", start: { x: -135.7, y: -259.6 }, eye: { x: -139.9, y: -256.8 } },
  { id: "kit-vang", name: "Nhà ban công", start: { x: 467.1, y: 136.7 }, eye: { x: 467.8, y: 131.7 } },
  { id: "kit-trang", name: "Nhà sân thượng", start: { x: 46.1, y: 196.7 }, eye: { x: 50.9, y: 195.6 } },
  { id: "bike", name: "Tiệm xe", start: { x: -186.2, y: 320.2 }, eye: { x: -186.6, y: 326 } },
  { id: "lo-su-north", name: "Ngõ Lò Sũ giao phố", start: { x: 385.1, y: -344.25 }, eye: { x: 378.1, y: -338.8 } },
  { id: "lo-su-court", name: "Ngõ sân Lò Sũ", start: { x: 427, y: -293 }, eye: { x: 427.5, y: -304 } },
  { id: "east-ring", name: "Đường ven phía Đông", start: { x: 513.9, y: -31 }, eye: { x: 505.5, y: -41 } },
  { id: "west-ring", name: "Đường ven phía Tây", start: { x: -223, y: -110 }, eye: { x: -214, y: -100 } },
  { id: "north-ring", name: "Đường ven phía Bắc", start: { x: 120, y: -544 }, eye: { x: 110, y: -535 } },
  { id: "south-ring", name: "Đường ven phía Nam", start: { x: 120, y: 432.6 }, eye: { x: 130, y: 424 } },
  { id: "trang-thi-alley", name: "Ngõ 7 Tràng Thi", start: { x: -143.37, y: 221.31 }, eye: { x: -140.87, y: 213.2 } },
  { id: "trang-thi-court-mouth", name: "Lối vào ngõ xuyên sân", start: { x: -146.91, y: 232.81 }, eye: { x: -143.37, y: 221.31 } },
  { id: "trang-thi-court", name: "Ngõ xuyên sân Tràng Thi", start: { x: -168.06, y: 237.66 }, eye: { x: -165.0, y: 227.41 } },
  { id: "new-alley", name: "Ngõ thông trong khối", start: { x: -121.15, y: -316.76 }, eye: { x: -129.55, y: -311.3 } },
  { id: "alley-junction", name: "Ngã ba trong ngõ", start: { x: -132.54, y: -187.73 }, eye: { x: -137.62, y: -194.62 } },
  ...courtViews,
  {
    id: "ba-tu-house",
    name: "Mẫu nhà Bà Tư",
    start: baTuHousePoint(-0.65, -5.1),
    eye: baTuHousePoint(4, -11.7),
  },
  {
    id: "temple",
    name: "Đền Ngọc Sơn",
    start: THE_HUC.viewpoint,
    eye: { x: 224.3, y: -277.12 },
  },
] as const;
type HanoiView = HanoiGate | (typeof streetViews)[number];

const MapSurface = memo(function MapSurface({ map }: { map: HanoiMap }) {
  const { west, north, east, south } = map.bounds;
  const points = (line: Point[]) =>
    line.map(({ x, y }) => `${x},${y}`).join(" ");
  const path = ({ outline, holes }: Polygon) =>
    [outline, ...(holes ?? [])].map((ring) => `M ${points(ring)} Z`).join(" ");
  return (
    <>
      <rect
        x={west}
        y={north}
        width={east - west}
        height={south - north}
        fill="#d8ddbb"
      />
      {map.water.map((area) => (
        <path key={area.id} d={path(area)} fillRule="evenodd" fill="#679992" />
      ))}
      {map.greenery.map((area) => (
        <path key={area.id} d={path(area)} fillRule="evenodd" fill="#92a771" />
      ))}
      {map.roads.map((segment) => (
        <polyline
          key={segment.id}
          points={points(segment.line)}
          fill="none"
          stroke={isPedestrianPath(segment.kind) ? "#c1bba9" : "#7d776a"}
          strokeWidth={roadWidth(segment.kind)}
          strokeLinejoin="round"
        />
      ))}
      {map.buildings.map((house) => (
        <path
          key={house.id}
          d={path(house)}
          fillRule="evenodd"
          fill="#a6745d"
        />
      ))}
    </>
  );
});

function MiniMap({
  map,
  player,
  route,
  pinned,
}: {
  map: HanoiMap;
  player?: Point & { heading: number };
  route: Point[];
  pinned?: Point;
}) {
  const { west, north, east, south } = player
    ? { west: player.x - 96, north: player.y - 126, east: player.x + 96, south: player.y + 126 }
    : map.bounds;
  return (
    <svg
      viewBox={`${west} ${north} ${east - west} ${south - north}`}
      aria-label="Mặt bằng Hà Nội từ OpenStreetMap"
    >
      <MapSurface map={map} />
      {player && <HanoiStreetLabels roads={map.roads} left={west} right={east} top={north} bottom={south} font={5.5} />}
      <line
        x1={THE_HUC.island.x}
        y1={THE_HUC.island.y}
        x2={THE_HUC.shore.x}
        y2={THE_HUC.shore.y}
        stroke="#a3372e"
        strokeWidth={6}
      />
      <text
        x={NGOC_SON.x - 7}
        y={NGOC_SON.y - 12}
        textAnchor="end"
        fill="#143e40"
        fontSize={13}
      >
        {NGOC_SON.name}
      </text>
      {HANOI_GATES.map((gate) => (
        <g key={gate.id}>
          <title>{gate.name}</title>
          <polygon
            points={gateCourt(gate)
              .outline.map(({ x, y }) => `${x},${y}`)
              .join(" ")}
            fill="#325f49"
            stroke="#fff3ce"
            strokeWidth={2}
          />
        </g>
      ))}
      {destinations.map(({ x, y, code, name }) => (
        <circle
          key={code}
          cx={x}
          cy={y}
          r={code === "lake" ? 6 : 3.2}
          fill="#f5d07a"
        >
          <title>{name}</title>
        </circle>
      ))}
      <text x={78} y={-92} fill="#143e40" fontSize={21}>
        Hồ Gươm
      </text>
      <text
        x={TURTLE_TOWER.x + 6}
        y={TURTLE_TOWER.y}
        fill="#143e40"
        fontSize={13}
      >
        Tháp Rùa
      </text>
      {player && (
        <>
          {route.length > 1 && (
            <polyline
              data-walk-route
              points={route.map(({ x, y }) => `${x},${y}`).join(" ")}
              fill="none"
              stroke="#1b654b"
              strokeWidth={4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          <g
            aria-label="Vị trí nhân vật"
            transform={`translate(${player.x} ${player.y}) rotate(${(player.heading * 180) / Math.PI})`}
          >
            <path
              d="M 0 -9 L 5 5 L 0 3 L -5 5 Z"
              fill="#fff"
              stroke="#284538"
              strokeWidth={2}
            />
          </g>
        </>
      )}
      {pinned && (
        <circle
          cx={pinned.x}
          cy={pinned.y}
          r={8}
          fill="#ff5a4f"
          stroke="#ffd24c"
          strokeWidth={3}
        />
      )}
    </svg>
  );
}

function WalkTrail({ route }: { route: Point[] }) {
  const geometry = useMemo(() => {
    const vertices: number[] = [];
    for (let index = 1; index < route.length; index++) {
      const from = route[index - 1]!;
      const to = route[index]!;
      const dx = to.x - from.x;
      const dz = to.y - from.y;
      const length = Math.hypot(dx, dz);
      if (!length) continue;
      const steps = Math.ceil(length);
      const ox = (dz / length) * 0.115;
      const oz = (-dx / length) * 0.115;
      for (let step = 0; step < steps; step++) {
        const a = {
          x: from.x + (dx * step) / steps,
          y: from.y + (dz * step) / steps,
        };
        const b = {
          x: from.x + (dx * (step + 1)) / steps,
          y: from.y + (dz * (step + 1)) / steps,
        };
        const ay = hanoiFootHeight(a) + 0.08;
        const by = hanoiFootHeight(b) + 0.08;
        vertices.push(
          a.x + ox,
          ay,
          a.y + oz,
          b.x - ox,
          by,
          b.y - oz,
          a.x - ox,
          ay,
          a.y - oz,
          a.x + ox,
          ay,
          a.y + oz,
          b.x + ox,
          by,
          b.y + oz,
          b.x - ox,
          by,
          b.y - oz,
        );
      }
    }
    const result = new THREE.BufferGeometry();
    result.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(vertices, 3),
    );
    return result;
  }, [route]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial color="#f8c661" side={THREE.DoubleSide} />
    </mesh>
  );
}

/** Đồng bộ camera khi đổi góc xem trong lab mà không phải hủy/dựng lại toàn bộ WebGPU Canvas. */
function CameraSync({
  config,
}: {
  config: { position: [number, number, number]; near: number; far: number; fov: number };
}) {
  const { camera, invalidate } = useThree();
  useEffect(() => {
    camera.position.set(...config.position);
    camera.near = config.near;
    camera.far = config.far;
    if (camera instanceof THREE.PerspectiveCamera) camera.fov = config.fov;
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, config, invalidate]);
  return null;
}

export default function HanoiPreview() {
  const [map, setMap] = useState<HanoiMap>();
  const [error, setError] = useState(false);
  const [view, setView] = useState<HanoiView>();
  const [player, setPlayer] = useState({
    ...gateSpawn(HANOI_GATES[0]),
    heading: 0,
  });
  const [destination, setDestination] = useState("lake");
  const [route, setRoute] = useState<Point[]>([]);
  const [noRoute, setNoRoute] = useState(false);
  const [satellite, setSatellite] = useState(false);
  const [satelliteStatus, setSatelliteStatus] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");
  const [satelliteOpacity, setSatelliteOpacity] = useState(0.75);
  const [aboveRoofs, setAboveRoofs] = useState(false);
  const [pickMode, setPickMode] = useState(false);
  const [pinned, setPinned] = useState<Point>();
  const target =
    destinations.find(({ code }) => code === destination) ?? destinations[0]!;
  const walking = !!view;
  const nearbyGate = walking
    ? HANOI_GATES.find(
        ({ x, y }) => Math.hypot(x - player.x, y - player.y) < 35,
      )?.id
    : undefined;
  const start = useMemo(
    () => view && ("start" in view ? view.start : gateSpawn(view)),
    [view],
  );
  const camera = useMemo(() => {
    if (!view) return overviewCamera;
    const eye = "eye" in view ? view.eye : courtPoint(view, 0, 9.8);
    return {
      position: [eye.x, "eye" in view ? 2.35 : 3.25, eye.y] as [
        number,
        number,
        number,
      ],
      near: 0.6,
      far: 470,
      fov: 65,
    };
  }, [view]);
  function selectView(next?: HanoiView) {
    if (view?.id === next?.id) return;
    setView(next);
    if (next)
      setPlayer({
        ...("start" in next ? next.start : gateSpawn(next)),
        heading: 0,
      });
    setRoute([]);
    setNoRoute(false);
  }
  const walk = useMemo(() => map && createPreviewWalk(map), [map]);
  const roadNameAt = useMemo(() => map && createHanoiRoadNames(map.roads), [map]);
  const heightAt = useMemo(() => {
    const surfaceAt = map && indexHanoiStreets(map.roads);
    return (point: Point) => hanoiFootHeight(point, surfaceAt);
  }, [map]);
  const locationName = walking ? roadNameAt?.(player) : undefined;
  const scenery = useMemo(() => {
    if (!map) return map;
    if (!map.context) return { ...map, alleySignPositions: ALLEY_SIGN_POSITIONS, compactOverview: !walking };
    const context = map.context;
    return {
      bounds: context.bounds,
      buildings: [...map.buildings, ...context.buildings],
      water: [...map.water, ...context.water],
      roads: [...map.roads, ...context.roads],
      greenery: [...map.greenery, ...context.greenery],
      plots: map.plots,
      alleySignPositions: ALLEY_SIGN_POSITIONS,
      compactOverview: !walking,
    };
  }, [map, walking]);
  const onMove = useCallback((point: Point, heading: number) => {
    setPlayer((current) =>
      current.x === point.x &&
      current.y === point.y &&
      current.heading === heading
        ? current
        : { ...point, heading },
    );
  }, []);
  useEffect(() => {
    const request = new AbortController();
    fetch(source, { signal: request.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Hanoi data unavailable");
        return response.json() as Promise<HanoiMap>;
      })
      .then((data) => setMap(planHanoiPreview(data)))
      .catch(() => {
        if (!request.signal.aborted) setError(true);
      });
    return () => request.abort();
  }, [planHanoiPreview]);
  const night = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("night");
  const labDetail = walking ? "street" : "overview";
  return (
    <main className={styles.scene}>
      {scenery && (
        <Canvas
          shadows="percentage"
          frameloop={walking ? "always" : "demand"}
          dpr={[1, 1.5]}
          camera={camera}
          onCreated={({ gl, scene, camera, invalidate }) => {
            if (process.env.NODE_ENV !== "development") return;
            const renderer = gl as unknown as THREE.WebGPURenderer;
            Object.assign(renderer.domElement, {
              measureHanoiFrame: () => {
                const { info } = renderer;
                const autoReset = info.autoReset;
                info.autoReset = false;
                try {
                  info.reset();
                  renderer.render(scene, camera);
                  const { drawCalls, triangles } = info.render;
                  let sceneTriangles = 0;
                  scene.traverse((object) => {
                    if (!(object instanceof THREE.Mesh)) return;
                    const geometry = object.geometry;
                    const count = geometry.index?.count ?? geometry.getAttribute("position")?.count ?? 0;
                    sceneTriangles += count / 3 * (object instanceof THREE.InstancedMesh ? object.count : 1);
                  });
                  return { drawCalls, triangles, sceneTriangles };
                } finally {
                  info.autoReset = autoReset;
                  invalidate();
                }
              },
            });
          }}
          gl={async (props) => {
            const renderer = new THREE.WebGPURenderer({
              ...(props as object),
              antialias: true,
            });
            await renderer.init();
            return renderer as never;
          }}
        >
          <CameraSync config={camera} />
          {walking && <fog attach="fog" args={[night ? "#0d1424" : "#c5dae5", 145, 430]} />}
          {/* ?night=1: xem cửa sổ sáng/đèn tiệm ban đêm mà không cần vào game */}
          {night ? (
            <>
              <color attach="background" args={["#0d1424"]} />
              <hemisphereLight args={["#3b4a6b", "#1a1712", 0.6]} />
              <directionalLight position={[-100, 190, 40]} intensity={0.25} />
              <HanoiGeometry map={scenery} night={1} labDetail={labDetail} />
            </>
          ) : (
            <HanoiGeometry lighting map={scenery} labDetail={labDetail} />
          )}
          <HanoiFlagMapContext.Provider value={scenery}>
            <GameHallPlacementContext.Provider value={LAB_GAME_HALL}>
              <HanoiDetails nearbyGate={nearbyGate} night={night ? 1 : 0} />
            </GameHallPlacementContext.Provider>
          </HanoiFlagMapContext.Provider>
          <NamHuongEntrance />
          <mesh rotation-x={-Math.PI / 2} position-y={(HANOI_SURFACE.ground + HANOI_SURFACE.greenery) / 2} receiveShadow>
            <shapeGeometry args={[entranceCourts]} />
            <meshStandardMaterial color="#baab95" roughness={1} />
          </mesh>
          {map && <HanoiPerimeter bounds={map.bounds} />}
          <Suspense fallback={null}>
            <BaTuHousePreview
              position={[
                BA_TU_HOUSE.x,
                hanoiFootHeight(BA_TU_HOUSE),
                BA_TU_HOUSE.y,
              ]}
              rotationY={BA_TU_HOUSE.yaw}
            />
          </Suspense>
          <SatelliteOverlay
            bounds={scenery.bounds}
            visible={satellite}
            opacity={satelliteOpacity}
            aboveRoofs={aboveRoofs}
            pickMode={pickMode}
            pinned={pinned}
            onPick={setPinned}
            onStatusChange={setSatelliteStatus}
          />
          {start && walk ? (
            <>
              <HanoiWalker
                start={start}
                walkable={walk.walkable}
                heightAt={heightAt}
                onMove={onMove}
              />
              <WalkTrail route={route} />
              {route.length > 0 && (
                <mesh
                  position={[target.x, HANOI_SURFACE.guide, target.y]}
                  rotation-x={-Math.PI / 2}
                >
                  <ringGeometry args={[1.5, 1.65, 32]} />
                  <meshBasicMaterial color="#f8c661" />
                </mesh>
              )}
            </>
          ) : (
            <OrbitControls
              minDistance={35}
              maxDistance={1050}
              maxPolarAngle={Math.PI / 2.15}
              enableDamping={false}
            />
          )}
        </Canvas>
      )}
      <section className={styles.panel}>
        <h1>Hà Nội · Hồ Gươm</h1>
        {error ? (
          <p>Chưa tải được dữ liệu bản đồ.</p>
        ) : !scenery ? (
          <p>Đang tải mặt bằng…</p>
        ) : (
          <>
            <p>
              {walking
                ? "WASD hoặc phím mũi tên để đi. Kéo chuột để đổi hướng."
                : "Kéo để xoay, cuộn để phóng to."}
            </p>
            <MiniMap
              map={scenery}
              player={walking ? player : undefined}
              route={route}
              pinned={pinned}
            />
            <ReferenceControls
              satellite={satellite}
              onToggleSatellite={() => setSatellite((v) => !v)}
              satelliteStatus={satelliteStatus}
              opacity={satelliteOpacity}
              onOpacityChange={setSatelliteOpacity}
              aboveRoofs={aboveRoofs}
              onToggleAboveRoofs={() => setAboveRoofs((v) => !v)}
              pickMode={pickMode}
              onTogglePickMode={() => setPickMode((v) => !v)}
              activePoint={pinned ?? (walking ? player : undefined)}
              pointLabel={pinned ? "Điểm đã chấm" : locationName ?? "Vị trí đang đứng"}
              onClearPin={pinned ? () => setPinned(undefined) : undefined}
            />
            <div className={styles.actions}>
              {HANOI_GATES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={view?.id === item.id}
                  onClick={() => selectView(item)}
                >
                  {item.name}
                </button>
              ))}
              {streetViews.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={view?.id === item.id}
                  onClick={() => selectView(item)}
                >
                  {item.name}
                </button>
              ))}
              {walking && (
                <>
                  <button type="button" onClick={() => selectView()}>
                    Xem từ trên
                  </button>
                  <select
                    aria-label="Điểm đến"
                    value={destination}
                    onChange={(event) => {
                      setDestination(event.target.value);
                      setRoute([]);
                      setNoRoute(false);
                    }}
                  >
                    {destinations.map((poi) => (
                      <option key={poi.code} value={poi.code}>
                        {poi.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const points = walk?.route(player, target) ?? [];
                      setRoute(points);
                      setNoRoute(points.length === 0);
                    }}
                  >
                    Chỉ đường
                  </button>
                </>
              )}
            </div>
            {walking &&
            route.length > 0 &&
            Math.hypot(player.x - target.x, player.y - target.y) < 2 ? (
              <p>Đã đến {target.name}.</p>
            ) : noRoute ? (
              <p>Chưa tìm được lối từ vị trí này.</p>
            ) : null}
          </>
        )}
        <a href="https://www.openstreetmap.org/copyright">
          © OpenStreetMap contributors
        </a>
        {" · "}
        <a href="https://openfreemap.org/">OpenFreeMap</a>
        {" · "}
        <a href="https://openmaptiles.org/">OpenMapTiles</a>
      </section>
    </main>
  );
}
