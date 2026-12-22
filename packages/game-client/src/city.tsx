// Cảnh ngoài phố (task 53 + 23): nền đất, sông Bến Sen, phố tĩnh (cityBuildings), NPC theo lịch giờ VN, người chơi khác,
// luồng sáng "Về Vườn" ở Cổng Xóm Vườn. Bấm NPC hoặc đứng trong vùng POI bấm E → bridge "openCityPoi" cho HUD mở bảng.
import { TakingPhoto } from "./PhotoMode";
import { useDispose } from "./hooks/use-dispose";
import { setDynamicGroup } from "./dynamic-colliders";
import { useContactShadow } from "./ContactShadows";
import { Suspense, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { RIDE_PHASE } from "@avoria/contracts";
import {
  SHOP_SITES, JOB_CENTER, WARD_CONTACT_NPC,
  DRIVING_GROUND,
  FUEL_STATIONS,
  NPCS,
  HANOI_MAP,
  HANOI_OFFSET,
  HANOI_PORTALS,
  INTERIORS,
  HANOI_SHOPS,
  PARK_POI_CODE,
  POIS,
  POI_SERVICE,
  WORLD_CONFIG,
  SHIPPER_GEAR_POI,
  SHIPPER_CONFIG,
  SHIPPER_PRACTICE_PARK,
  findCityRoute,
  isNearPoi,
  inParkArea,
  cityPoiShortcut,
  nearestCityPoi,
  isCityPoiInteractive,
  npcShiftAt,
  poiLocations,
  poiDoorAreas,
  type PoiDef,
} from "@avoria/game-config";
import { CONTEXT_ACTION, type GameBridge, type GameCommand } from "./bridge";
import { NAV_TRAIL_NAME, brakeWarning, distanceToNextTurn, offsetNavTrail, routeTurns } from "./hanoi/nav-trail-lanes";
import { useContextInteraction } from "./hooks/use-context-interaction";
import { CityRoot } from "./CityRoot";
import { HanoiGeometry } from "./hanoi/HanoiGeometry";
import { HanoiDetails } from "./hanoi/HanoiDetails";
import { HanoiPerimeter } from "./hanoi/HanoiPerimeter";
import { GatePortal } from "./gatePortal";
import { NpcModel, namePlate } from "./npcs";
import { NPC_ACTION } from "./npc-animation";
import { useShopSigns } from "./job-markers";
import { TrafficSignals } from "./hanoi/TrafficSignals";
import { usePlayerPos } from "./hooks/use-player-pos";
import { useStreetNpcDialogue } from "./hooks/use-street-npc-dialogue";
import { RemotePlayers } from "./RemotePlayers";
import { NpcRideDrivers } from "./hanoi/NpcRideDrivers";
import { OverheadBubble } from "./speechBubble";
import { vnHour } from "./world";
import { CityWorkMarkers, useCityDiscoveryMarkers } from "./CityWorkMarkers";
import { citySurfaceHeight } from "./city-surface";
import { ShipperPracticeMarker, ShipperStopRing } from "./ShipperPracticeMarker";
import { ShipperStreetHandoff } from "./ShipperStreetHandoff";
import { useCityWalkReady } from "./hooks/use-city-walk-ready";

const gatePoi = POIS.find((p) => p.code === "cong_xom_vuon")!;
const gate = gatePoi.at;
// Luồng sáng đặt ngay trong lòng cổng, cách điểm xuất hiện (200, 140) 12 m: vừa ra phố không đứng trong vòng
export const CITY_PORTAL: [number, number] = [gate.x, gate.y + 2];
// Giới hạn bán kính render NPC dịch vụ quanh người chơi.
const NPC_DRAW = 60;
const NPC_HIDE = 72;

export function npcInRange(distanceSq: number, visible: boolean) {
  return distanceSq < (visible ? NPC_HIDE : NPC_DRAW) ** 2;
}

function usePooledNpc(x: number, z: number, active = true) {
  const root = useRef<THREE.Group>(null);
  useContactShadow(root);
  const player = usePlayerPos();
  const [admitted, setAdmitted] = useState(false);
  const admittedRef = useRef(false);
  useFrame(() => {
    const group = root.current;
    if (!group) return;
    const distanceSq = (player.x - x) ** 2 + (player.z - z) ** 2;
    group.visible = active && npcInRange(distanceSq, group.visible);
    if (group.visible && !admittedRef.current) {
      admittedRef.current = true;
      setAdmitted(true);
    }
  });
  return { root, admitted };
}

type CityLabels = Map<string, THREE.Sprite>;
function disposePlate(plate: THREE.Sprite) {
  plate.material.map?.dispose();
  plate.material.dispose();
}

function CityNpcPlate({ name, subtitle, labels }: { name: string; subtitle: string; labels?: CityLabels }) {
  const plate = useMemo(() => {
    if (!labels) return namePlate(name, subtitle);
    const key = JSON.stringify([name, subtitle]);
    let source = labels.get(key);
    if (!source) labels.set(key, (source = namePlate(name, subtitle)));
    return new THREE.Sprite(source.material).copy(source);
  }, [name, subtitle, labels]);
  useDispose(plate, (sprite) => { if (!labels) disposePlate(sprite); });
  return <primitive visible={!useContext(TakingPhoto)} object={plate} position={[0, 1.95, 0]} />;
}


/** NPC đang đứng ở POI nào theo giờ VN (null = giờ này không có mặt, vd. Ông Năm câu cá 5–21 giờ). */
function npcPoi(code: string, hour: number): PoiDef | null {
  const n = NPCS.find((x) => x.code === code)!;
  const s = npcShiftAt(n, hour);
  return s ? (POIS.find((p) => p.code === s.poi) ?? null) : null;
}

const CityNpc = memo(function CityNpc({
  code,
  name,
  poi,
  active = true,
  bridge,
  labels,
  dialogue,
  mark,
}: {
  code: string;
  name: string;
  poi: PoiDef;
  active?: boolean;
  bridge: GameBridge;
  labels: CityLabels;
  dialogue?: string;
  mark?: string;
}) {
  const playerPos = usePlayerPos();
  const { root, admitted } = usePooledNpc(poi.at.x, poi.at.y, active);
  const body = useRef<THREE.Group>(null);
  const [near, setNear] = useState(false);
  const hovered = useRef(false);
  const isVisible = useCallback(() => root.current?.visible === true, [root]);
  // quay mặt nhìn người chơi khi lại gần
  useFrame((_, dt) => {
    if (!isVisible()) {
      if (hovered.current) {
        hovered.current = false;
        document.body.style.cursor = "";
      }
      if (near) setNear(false);
      return;
    }
    const g = body.current;
    const distance = Math.hypot(playerPos.x - poi.at.x, playerPos.z - poi.at.y);
    const inTalkRange = distance <= WORLD_CONFIG.npcTalkRange;
    if (near !== inTalkRange) setNear(inTalkRange);
    if (!g || distance > 8) return;
    const want = Math.atan2(playerPos.x - poi.at.x, playerPos.z - poi.at.y);
    g.rotation.y +=
      Math.atan2(Math.sin(want - g.rotation.y), Math.cos(want - g.rotation.y)) *
      Math.min(1, dt * 5);
  });
  // Server kiểm lại phạm vi khi giao dịch, ở đây chỉ đỡ mở bảng từ xa.
  const canOpen = () =>
    poiDoorAreas(poi.code) || poi.services?.includes(POI_SERVICE.FISHING)
      ? isNearPoi({ x: playerPos.x, y: playerPos.z }, poi.code)
      : Math.hypot(playerPos.x - poi.at.x, playerPos.z - poi.at.y) <= Math.max(WORLD_CONFIG.npcTalkRange, poi.radius);
  const openPoi = () => bridge.emit({ type: "openCityPoi", code: poi.code });
  const open = (e: ThreeEvent<MouseEvent>) => {
    if (!isVisible()) return;
    e.stopPropagation();
    if (canOpen()) openPoi();
  };
  useContextInteraction(bridge, () => {
    if (!active || !isVisible()) return null;
    const distance = Math.hypot(playerPos.x - poi.at.x, playerPos.z - poi.at.y);
    if (distance > WORLD_CONFIG.npcTalkRange || !canOpen()) return null;
    return {
      id: `city-npc:${code}:${poi.at.x}:${poi.at.y}`,
      kind: isInteriorEntrance(poi.code) ? CONTEXT_ACTION.ENTER : CONTEXT_ACTION.TALK,
      distance,
      activate: openPoi,
    };
  });
  return (
    <group
      ref={root}
      visible={false}
      position={[
        poi.at.x,
        citySurfaceHeight(poi.at.x, poi.at.y) + 0.008,
        poi.at.y,
      ]}
      userData={{ npc: code }}
    >
      {admitted && (
        <>
          <group
            ref={body}
            onClick={open}
            onPointerOver={() => {
              if (!isVisible()) return;
              hovered.current = true;
              document.body.style.cursor = "pointer";
            }}
            onPointerOut={() => {
              if (!hovered.current) return;
              hovered.current = false;
              document.body.style.cursor = "";
            }}
          >
            <Suspense fallback={null}>
              <NpcModel code={poi.code === JOB_CENTER ? WARD_CONTACT_NPC : code} action={near ? NPC_ACTION.GREET : NPC_ACTION.IDLE} isVisible={isVisible} />
            </Suspense>
          </group>
          <CityNpcPlate name={mark ? `${mark}  ${name}` : name} subtitle={poi.name} labels={labels} />
          {active && dialogue && <OverheadBubble chat={dialogue} baseY={2.65} />}
        </>
      )}
    </group>
  );
});

const shopNpcs = HANOI_SHOPS.map((shop) => {
  const poi = POIS.find((p) => p.code === shop.code)!;
  return { key: `${shop.gate}:${shop.code}`, poi: { ...poi, at: shop.at } };
});

function outdoors(poi: PoiDef) {
  return !INTERIORS[poi.code] && !HANOI_SHOPS.some((shop) => shop.code === poi.code);
}

const scheduledNpcs = NPCS.flatMap((npc) => {
  const at = npc.schedule.map((slot) => POIS.find((poi) => poi.code === slot.poi))
    .find((poi) => poi && outdoors(poi));
  return at ? [{ npc, at }] : [];
});

function CityNpcs({ bridge, rain }: { bridge: GameBridge; rain: boolean }) {
  const [fishingPoi, setFishingPoi] = useState<string>();
  const [handoff, setHandoff] = useState<Extract<GameCommand, { type: "shipperHandoff" }> | null>(null);
  useEffect(() => bridge.onCommand((command) => {
    if (command.type === "fishing") setFishingPoi(command.view?.poi);
    if (command.type === "shipperHandoff") setHandoff(command.active ? command : null);
  }), [bridge]);
  const receivingPoi = handoff?.host?.passenger ? null : handoff?.host?.poi;
  const [hour, setHour] = useState(vnHour);
  const { npcs: marks } = useCityDiscoveryMarkers();
  const labels = useMemo<CityLabels>(() => new Map(), []);
  const scheduled = useMemo(() => scheduledNpcs.map(({ npc, at }) => {
    const current = npcPoi(npc.code, Math.floor(hour));
    const active = !!current && outdoors(current);
    return { npc, poi: active ? current : at, active };
  }), [hour]);
  const speakers = useMemo(() => [
    ...shopNpcs.map(({ key, poi }) => ({ id: key, x: poi.at.x, z: poi.at.y })),
    ...scheduled.filter(({ active }) => active).map(({ npc, poi }) => ({ id: npc.code, x: poi.at.x, z: poi.at.y })),
  ], [scheduled]);
  const bubbles = useStreetNpcDialogue(bridge, rain, speakers);
  // Đăng ký thân NPC đang có mặt ngoài phố để đi bộ và lái xe không xuyên qua NPC
  useEffect(() => {
    setDynamicGroup(
      "city-npcs",
      speakers.map(({ x, z }) => ({ kind: "circle" as const, x, z, r: 0.32, height: 1.65 })),
    );
    return () => setDynamicGroup("city-npcs", []);
  }, [speakers]);
  useDispose(labels, (cache) => cache.forEach(disposePlate));
  useEffect(() => {
    const id = setInterval(() => setHour(vnHour()), 60_000);
    return () => clearInterval(id);
  }, []);
  return (
    <>
      {shopNpcs.map(({ key, poi }) => (
        <CityNpc key={key} code={poi.npc!} name={NPCS.find((npc) => npc.code === poi.npc)!.name}
          poi={poi} active={poi.code !== receivingPoi && poi.code !== fishingPoi} bridge={bridge} labels={labels} mark={marks[poi.npc!]} dialogue={bubbles.find(({ id }) => id === key)?.text} />
      ))}
      {scheduled.map(({ npc, poi, active }) => (
        <CityNpc key={npc.code} code={npc.code} name={npc.name}
          poi={poi} active={active && poi.code !== receivingPoi && poi.code !== fishingPoi} bridge={bridge} labels={labels} mark={marks[npc.code]} dialogue={bubbles.find(({ id }) => id === npc.code)?.text} />
      ))}
      <ShipperStreetHandoff bridge={bridge} handoff={handoff} />
    </>
  );
}

function isInteriorEntrance(code: string) {
  return Object.values(INTERIORS).some((room) => room.poi === code && room.kind !== DRIVING_GROUND.kind);
}

/** Phím E ngoài phố: mở POI có vùng tương tác đang đứng (gần tâm nhất), trừ Cổng (đi vào luồng sáng để về). */
function PoiKey({ bridge }: { bridge: GameBridge }) {
  const playerPos = usePlayerPos();
  useContextInteraction(bridge, () => {
    const pos = { x: playerPos.x, y: playerPos.z };
    const poi = nearestCityPoi(pos);
    const action = cityPoiShortcut(poi, inParkArea(pos));
    if (!action) return null;
    const points = poi && poi.code === action.code
      ? poiDoorAreas(poi.code)?.map(({ at }) => at) ?? poiLocations(poi)
      : [];
    return {
      id: `city-poi:${action.code}`,
      kind: isInteriorEntrance(action.code) ? CONTEXT_ACTION.ENTER
        : poi?.npc ? CONTEXT_ACTION.TALK : CONTEXT_ACTION.OPEN,
      distance: points.length
        ? Math.min(...points.map(({ x, y }) => Math.hypot(pos.x - x, pos.y - y)))
        : Number.MAX_VALUE,
      activate: () => bridge.emit({ type: "openCityPoi", ...action }),
    };
  });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (
        e.code !== "KeyE" ||
        e.repeat ||
        (el &&
          (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable))
      )
        return;
      const pos = { x: playerPos.x, y: playerPos.z };
      const action = cityPoiShortcut(nearestCityPoi(pos), inParkArea(pos));
      if (action) bridge.emit({ type: "openCityPoi", ...action });
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      document.body.style.cursor = "";
    };
  }, [bridge, playerPos]);
  return null;
}

function makeSquareFrameGeometry(half: number, border = 0.24) {
  const inner = Math.max(0.2, half - border);
  // 4 dải chữ nhật tạo khung vuông nằm trong đúng phạm vi ±half (mặt XZ, Y = 0)
  const rects: [number, number, number, number][] = [
    [-half, half, -half, -inner],
    [-half, half, inner, half],
    [-half, -inner, -inner, inner],
    [inner, half, -inner, inner],
  ];
  const pos = new Float32Array(rects.length * 6 * 3);
  const norm = new Float32Array(rects.length * 6 * 3);
  let k = 0;
  for (const [x0, x1, z0, z1] of rects) {
    const verts = [
      x0, 0, z0, x0, 0, z1, x1, 0, z1,
      x0, 0, z0, x1, 0, z1, x1, 0, z0,
    ];
    for (let i = 0; i < verts.length; i += 3) {
      pos[k] = verts[i]!;
      pos[k + 1] = verts[i + 1]!;
      pos[k + 2] = verts[i + 2]!;
      norm[k + 1] = 1;
      k += 3;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(norm, 3));
  return g;
}

/** Khung dưới đất cho trạm xăng/sạc, điểm Shipper và điểm đang dẫn đường. */
function PoiZoneBox({
  poi,
  color,
  beacon = false,
}: {
  poi: PoiDef;
  color: string;
  beacon?: boolean;
}) {
  const playerPos = usePlayerPos();
  const frameMat = useRef<THREE.MeshBasicMaterial>(null);
  const fillMat = useRef<THREE.MeshBasicMaterial>(null);
  // Vạch chỉ dẫn của trạm nằm trong sân và cùng hướng với mô hình trạm.
  const lot = poi.code in FUEL_STATIONS ? HANOI_MAP.lots?.find((item) => item.id === poi.code) : undefined;
  const yaw = lot ? THREE.MathUtils.degToRad(lot.angle) : 0;
  const half = lot ? Math.min(poi.radius, Math.min(lot.w, lot.d) / 2 - 0.2) : poi.radius;
  const frameGeo = useMemo(() => makeSquareFrameGeometry(half), [half]);
  const fillGeo = useMemo(
    () => new THREE.PlaneGeometry(half * 2, half * 2).rotateX(-Math.PI / 2),
    [half],
  );
  useDispose(frameGeo, (g) => g.dispose());
  useDispose(fillGeo, (g) => g.dispose());
  const y = useMemo(() => citySurfaceHeight(poi.at.x, poi.at.y) + 0.04, [poi.at.x, poi.at.y]);

  useFrame(({ clock }) => {
    const inside =
      Math.abs(playerPos.x - poi.at.x) <= poi.radius &&
      Math.abs(playerPos.z - poi.at.y) <= poi.radius;
    if (frameMat.current) {
      frameMat.current.opacity = inside
        ? 0.92
        : 0.44 + 0.1 * Math.sin(clock.elapsedTime * 2.4);
    }
    if (fillMat.current) {
      fillMat.current.opacity = inside ? 0.16 : 0.05;
    }
  });

  return (
    <group position={[poi.at.x, y, poi.at.y]} rotation={[0, yaw, 0]}>
      <mesh geometry={frameGeo}>
        <meshBasicMaterial ref={frameMat} color={color} transparent opacity={0.5} depthWrite={false} />
      </mesh>
      <mesh geometry={fillGeo}>
        <meshBasicMaterial ref={fillMat} color={color} transparent opacity={0.05} depthWrite={false} />
      </mesh>
      {beacon && (
        <mesh position={[0, 2.2, 0]}>
          <cylinderGeometry args={[0.75, 0.75, 4.4, 20, 1, true]} />
          <meshBasicMaterial color={color} transparent opacity={0.22} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}

const FUEL_POIS = POIS.filter((p) => p.code in FUEL_STATIONS);

const interactionSpots = POIS.flatMap((poi) => {
  if (poi.code === PARK_POI_CODE) return [];
  if (!isCityPoiInteractive(poi) || poi.code in FUEL_STATIONS || poi.services?.includes(POI_SERVICE.FISHING)) return [];
  const doors = poiDoorAreas(poi.code);
  // Kiểm cả mép vạch để bó vỉa không che cạnh ngoài khi vùng đứng đi qua hai mặt nền.
  if (doors) return doors.map((area) => {
    const { at, yaw, halfWidth, halfDepth } = area;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    const corners = [-halfWidth, halfWidth].flatMap((x) => [-halfDepth, halfDepth].map((z) =>
      citySurfaceHeight(at.x + x * cos + z * sin, at.y - x * sin + z * cos),
    ));
    const y = Math.max(
      citySurfaceHeight(at.x, at.y) + 0.085,
      (area.floorY ?? 0) + 0.02,
      ...corners.map((height) => height + 0.02),
    );
    return { ...area, code: poi.code, y };
  });
  if (INTERIORS[poi.code]) return [];
  // Vạch lô cho thuê xoay theo mặt tiền và nằm gọn trên vỉa hè, không tràn xuống lòng đường.
  const site = SHOP_SITES.find(({ code }) => code === poi.code);
  if (site) return [{ at: site.at, code: poi.code, yaw: site.yaw, halfWidth: 1.7, halfDepth: 1.1, y: citySurfaceHeight(site.at.x, site.at.y) + 0.05 }];
  return poiLocations(poi).map((at) => ({
    at, code: poi.code, yaw: 0, halfWidth: poi.radius, halfDepth: poi.radius,
    y: citySurfaceHeight(at.x, at.y) + 0.05,
  }));
});

function StreetShopSigns() {
  const player = usePlayerPos();
  const signs = useShopSigns();
  const [near, setNear] = useState(0);
  useFrame(() => {
    let best = 14, slot = 0;
    for (const site of SHOP_SITES) {
      const d = Math.hypot(site.at.x-player.x,site.at.y-player.z);
      if (d < best) { best = d; slot = site.slot; }
    }
    if (slot !== near) setNear(slot);
  });
  const site = SHOP_SITES[near-1];
  if (!site) return null;
  const {x,y} = site.at;
  return <group position={[x,citySurfaceHeight(x,y),y]}>
    <CityNpcPlate name={signs[near-1] ?? (signs.length ? "Chưa mở" : "Mặt bằng cho thuê")} subtitle={site.name} />
  </group>;
}

function PoiZones({ bridge }: { bridge: GameBridge }) {
  const markers = useRef<THREE.InstancedMesh>(null);
  const outline = useMemo(() => makeSquareFrameGeometry(1, 0.055), []);
  useDispose(outline, (g) => g.dispose());
  const [shipperCode, setShipperCode] = useState<string | null>(null);
  const [arrival, setArrival] = useState<Extract<GameCommand, { type: "shipperArrival" }>["target"]>(null);
  const [handoff, setHandoff] = useState(false);
  const [rideStop, setRideStop] = useState<{ x: number; y: number } | null>(null);
  useEffect(
    () =>
      bridge.onCommand((c) => {
        if (c.type === "setNavRoute") setShipperCode(c.shipperCode ?? null);
        if (c.type === "shipperArrival") setArrival(c.target);
        if (c.type === "shipperHandoff") setHandoff(c.active);
        if (c.type === "npcRide" && c.ride?.phase !== RIDE_PHASE.RIDING) {
          setRideStop(c.ride?.route?.at(-1) ?? null);
        }
      }),
    [bridge],
  );
  const shipperPoi = shipperCode ? POIS.find((p) => p.code === shipperCode) ?? null : null;

  useLayoutEffect(() => {
    const batch = markers.current;
    if (!batch) return;
    const matrix = new THREE.Matrix4();
    const scale = new THREE.Vector3();
    let count = 0;
    for (const { at, code, yaw, halfWidth, halfDepth, y } of interactionSpots) {
      if (code === shipperCode) continue;
      matrix.makeRotationY(yaw).scale(scale.set(halfWidth, 1, halfDepth));
      matrix.setPosition(at.x, y, at.y);
      batch.setMatrixAt(count++, matrix);
    }
    batch.count = count;
    batch.instanceMatrix.needsUpdate = true;
    batch.computeBoundingSphere();
  }, [shipperCode]);

  return (
    <group>
      <StreetShopSigns />
      <instancedMesh ref={markers} args={[outline, undefined, interactionSpots.length]}>
        <meshBasicMaterial color="#63e48b" transparent opacity={0.72} depthWrite={false} />
      </instancedMesh>
      {FUEL_POIS.filter((poi) => poi.code !== shipperCode).map((poi) => (
        <PoiZoneBox
          key={poi.code}
          poi={poi}
          color={FUEL_STATIONS[poi.code] === "petrol" ? "#f59e0b" : "#34d399"}
        />
      ))}
      {rideStop && <ShipperStopRing point={{ ...rideStop, radius: SHIPPER_CONFIG.handoffRadiusM }}
        holdSeconds={SHIPPER_CONFIG.arrivalHoldSeconds} maxSpeed={SHIPPER_CONFIG.arrivalMaxSpeed} />}
      {arrival ? <ShipperStopRing key={arrival.key} point={arrival} holdSeconds={arrival.holdSeconds}
        maxSpeed={arrival.maxSpeed} onProgress={(distance, progress) => bridge.emit({
          type: "shipperArrivalProgress", key: arrival.key, distance, progress,
        })} /> : shipperPoi && !handoff && <PoiZoneBox key={`shipper:${shipperPoi.code}`} poi={shipperPoi} color="#fbbf24" beacon />}
    </group>
  );
}

/** Sông Bến Sen: mặt nước ánh trời, sóng nhẹ bằng pháp tuyến nhiễu (không dời đỉnh). */

const NAV_ARROW_END_GAP = 6;
const NAV_GREEN = new THREE.Color("#49e06c");
const NAV_ORANGE = new THREE.Color("#ff9329");

/** Dải mũi tên 3D trên mặt phố bám theo lộ trình dẫn đường từ CityPoiNav. */
function NavTrail({ bridge }: { bridge: GameBridge }) {
  const [normalRoute, setRoute] = useState<{ x: number; y: number }[]>([]);
  const [driving, setDriving] = useState(false);
  const [practice, setPractice] = useState<Extract<GameCommand, { type: "shipperPractice" }> | null>(null);
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);
  const speed = useRef(0);
  const place = useRef<{ x: number; y: number } | null>(null);
  const warning = useRef({ target: 0, shown: 0 });
  const turns = useMemo(() => routeTurns(normalRoute), [normalRoute]);

  useEffect(
    () =>
      bridge.onCommand((c) => {
        if (c.type === "setNavRoute") setRoute(c.points);
        if (c.type === "shipperPractice") setPractice(c.key ? c : null);
      }),
    [bridge],
  );
  useEffect(() => {
    // Mũi tên đổi sang cam khi quãng phanh v²/(2·a) của xe tiến sát khúc cua kế tiếp.
    // Tính theo lần báo vị trí (~7 lần/giây) chứ không mỗi khung hình; đi bộ luôn xanh.
    const update = () => {
      warning.current.target = driving && normalRoute.length > 1
        ? brakeWarning(speed.current, distanceToNextTurn(normalRoute, place.current ?? normalRoute[0]!, turns))
        : 0;
    };
    update();
    return bridge.onEvent((event) => {
      if (event.type === "rideControls") setDriving(event.riding);
      if (event.type === "cityMove") {
        place.current = event;
        speed.current = event.speed ?? 0;
        update();
      }
    });
  }, [bridge, normalRoute, turns, driving]);
  const practiceRoute = useMemo(() => {
    const shop = POIS.find((p) => p.code === SHIPPER_GEAR_POI);
    return practice && shop ? findCityRoute(shop.at, SHIPPER_PRACTICE_PARK, true) : null;
  }, [practice]);
  const route = practiceRoute ?? normalRoute;

  const chevronGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    // Đỉnh mũi tên chữ V hướng +Z trong mặt XZ
    const verts = new Float32Array([
      0, 0, 0.55, -0.5, 0, -0.35, 0, 0, -0.08, 0, 0, 0.55, 0, 0, -0.08, 0.5, 0,
      -0.35,
    ]);
    g.setAttribute("position", new THREE.BufferAttribute(verts, 3));
    return g;
  }, []);

  useDispose(chevronGeo, (g) => g.dispose());

  const markers = useMemo(() => {
    const trail = offsetNavTrail(route, driving);
    const out: { x: number; y: number; z: number; yaw: number }[] = [];
    // Lộ trình đi theo lưới 2 m nên gấp khúc: lấy hướng theo dây cung ±1,5 m cho mũi tên khỏi quay ngang dọc
    const cum = [0];
    for (let i = 1; i < trail.length; i++)
      cum.push(cum[i - 1]! + Math.hypot(trail[i]!.x - trail[i - 1]!.x, trail[i]!.y - trail[i - 1]!.y));
    const total = cum.at(-1) ?? 0;
    const at = (d: number) => {
      let i = 1;
      while (i < trail.length - 1 && cum[i]! < d) i++;
      const a = trail[i - 1]!, b = trail[i]!;
      const t = Math.min(1, Math.max(0, (d - cum[i - 1]!) / (cum[i]! - cum[i - 1]! || 1)));
      return { x: a.x + (b.x - a.x) * t, z: a.y + (b.y - a.y) * t };
    };
    // Gần đích thì để vòng đích dẫn, không rải mũi tên sát cửa hàng
    for (let d = 1.6; d < total - NAV_ARROW_END_GAP && out.length < 180; d += 3.5) {
      const p = at(d), back = at(d - 1.5), ahead = at(d + 1.5);
      out.push({ x: p.x, y: citySurfaceHeight(p.x, p.z) + 0.08, z: p.z, yaw: Math.atan2(ahead.x - back.x, ahead.z - back.z) });
    }
    return out;
  }, [route, driving]);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    markers.forEach((m, i) => {
      dummy.position.set(m.x, m.y, m.z);
      dummy.rotation.set(0, m.yaw, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.count = markers.length;
    mesh.instanceMatrix.needsUpdate = true;
  }, [markers]);

  useFrame(({ clock }, delta) => {
    const material = matRef.current;
    if (!material || markers.length === 0) return;
    material.opacity = 0.68 + Math.sin(clock.elapsedTime * 4) * 0.22;
    // Bật nhanh, tắt chậm để cảnh báo không nhấp nháy theo nhịp làm tròn của cityMove.
    const { target, shown } = warning.current;
    warning.current.shown = shown + (target - shown) * (1 - Math.exp(-delta / (target > shown ? 0.12 : 0.4)));
    material.color.lerpColors(NAV_GREEN, NAV_ORANGE, warning.current.shown);
  });

  const end = route.at(-1);
  if (!practice && (!end || route.length < 2)) return null;
  return (
    <group name={NAV_TRAIL_NAME}>
      {markers.length > 0 && (
        <instancedMesh
          ref={meshRef}
          args={[chevronGeo, undefined, 180]}
          frustumCulled={false}
        >
          <meshBasicMaterial
            ref={matRef}
            color="#49e06c"
            transparent
            opacity={0.85}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </instancedMesh>
      )}
      {practice?.key ? (
        <ShipperPracticeMarker key={practice.key} progressKey={practice.key} bridge={bridge}
          holdSeconds={practice.holdSeconds} maxSpeed={practice.maxSpeed} />
      ) : end && <mesh
        position={[end.x, citySurfaceHeight(end.x, end.y) + 0.07, end.y]}
        rotation-x={-Math.PI / 2}
      >
        <ringGeometry args={[1.05, 1.45, 32]} />
        <meshBasicMaterial
          color="#49e06c"
          transparent
          opacity={0.85}
          depthWrite={false}
        />
      </mesh>}
    </group>
  );
}

export function City({
  active = true,
  bridge,
  rain = false,
  night = 0,
  maxNear = 24,
  lampLights = 2,
  landmarkRange,
  landmarkShadow,
  deferDetails,
  streamLandmarks,
  ambientTier,
  onGeometryReady,
  onGeometryProgress,
}: {
  active?: boolean;
  lampLights?: number;
  landmarkRange?: number;
  landmarkShadow?: number;
  deferDetails?: boolean;
  streamLandmarks?: boolean;
  ambientTier?: import("./world").Quality;
  onGeometryReady?: () => void;
  onGeometryProgress?: (ratio: number) => void;
  bridge: GameBridge;
  rain?: boolean;
  night: number;
  maxNear?: number;
}) {
  const ambientEnabled = ambientTier !== undefined;
  const walkReady = useCityWalkReady();
  const readiness = useMemo(() => ({ geometry: false, details: false }), [ambientEnabled]);
  const geometryReady = useCallback(() => {
    readiness.geometry = true;
    if (readiness.details) onGeometryReady?.();
  }, [readiness, onGeometryReady]);
  const detailsReady = useCallback(() => {
    readiness.details = true;
    if (readiness.geometry) onGeometryReady?.();
  }, [readiness, onGeometryReady]);
  return (
    <>
      <CityRoot active={active}>
        <TrafficSignals bridge={active ? bridge : undefined}>
          <group position={[HANOI_OFFSET.x, 0, HANOI_OFFSET.y]}>
            <HanoiGeometry rain={rain} map={HANOI_MAP} night={night} labDetail="street" ambientTier={ambientTier} onReady={geometryReady} onPartProgress={onGeometryProgress} />
            <HanoiPerimeter bounds={HANOI_MAP.bounds} />
            {walkReady && <HanoiDetails
              fallingLeaves={ambientEnabled && ambientTier !== "Thấp"}
              bridge={active ? bridge : undefined}
              night={night}
              lampLights={lampLights}
              landmarkRange={landmarkRange}
              landmarkShadow={landmarkShadow}
              deferDetails={deferDetails}
              streamLandmarks={streamLandmarks}
              onReady={detailsReady}
            />}
          </group>
        </TrafficSignals>
      </CityRoot>
      {active && <CityActors bridge={bridge} rain={rain} night={night} maxNear={maxNear} />}
    </>
  );
}

function CityActors({ bridge, rain, night, maxNear }: { bridge: GameBridge; rain: boolean; night: number; maxNear: number }) {
  const takingPhoto = useContext(TakingPhoto);
  return (
    <>
      <CityNpcs bridge={bridge} rain={rain} />
      <group visible={!takingPhoto}><CityWorkMarkers /></group>
      <RemotePlayers bridge={bridge} maxNear={maxNear} outdoors night={night} rain={rain} />
      <NpcRideDrivers bridge={bridge} />
      <PoiKey bridge={bridge} />
      <group visible={!takingPhoto}>
        <PoiZones bridge={bridge} />
        <NavTrail bridge={bridge} />
      </group>
      {/* Cửa phòng: giữ bảng tên trên lối vào và mở phòng khi bước vào vạch xanh. */}
      {Object.values(INTERIORS).map((r) => {
        if (r.kind === DRIVING_GROUND.kind) return null;
        // phòng không còn cửa ngoài phố (Hàng Hành giờ dựng thẳng trên bản đồ) thì không vẽ cổng
        const poi = POIS.find((p) => p.code === r.poi);
        if (!poi) return null;
        const at = poiDoorAreas(poi.code)?.[0]?.entrance ?? poi.at;
        return (
          <GatePortal
            key={r.poi}
            bridge={bridge}
            at={[at.x, at.y]}
            y={citySurfaceHeight(at.x, at.y)}
            label={`Vào ${r.name}`}
            onEnter={{ type: "openCityPoi", code: r.poi }}
          />
        );
      })}
      {HANOI_PORTALS.map((p) => (
        <GatePortal
          key={p.id}
          bridge={bridge}
          at={[p.at.x, p.at.y]}
          to="farm"
        />
      ))}
      {POIS.filter((poi) => poi.services?.includes(POI_SERVICE.WARD_OFFICE)).map((poi) => {
        const at = poiDoorAreas(poi.code)?.[0]?.entrance ?? poi.at;
        return <GatePortal key={poi.code} bridge={bridge} at={[at.x, at.y]} y={citySurfaceHeight(at.x, at.y)}
          label={poi.name} onEnter={{ type: "openCityPoi", code: poi.code }} />;
      })}
    </>
  );
}
