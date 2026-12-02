// Cảnh ngoài phố (task 53 + 23): nền đất, sông Bến Sen, phố tĩnh (cityBuildings), NPC theo lịch giờ VN, người chơi khác,
// luồng sáng "Về Vườn" ở Cổng Xóm Vườn. Bấm NPC hoặc đứng trong vùng POI bấm E → bridge "openCityPoi" cho HUD mở bảng.
import { useDispose } from "./hooks/use-dispose";
import { useContactShadow } from "./ContactShadows";
import { Suspense, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import {
  NPCS,
  HANOI_AMBIENT_NPCS,
  HANOI_MAP,
  HANOI_OFFSET,
  HANOI_PORTALS,
  INTERIORS,
  HANOI_SHOPS,
  POIS,
  WORLD_CONFIG,
  isNearPoi,
  toHanoiWorld,
  type HanoiAmbientNpc,
  type PoiDef,
} from "@avoria/game-config";
import type { GameBridge } from "./bridge";
import { Character, SAMPLE_LOOKS } from "./character";
import { HanoiGeometry } from "./hanoi/HanoiGeometry";
import { HanoiDetails } from "./hanoi/HanoiDetails";
import { HanoiPerimeter } from "./hanoi/HanoiPerimeter";
import { GatePortal } from "./gatePortal";
import { NpcModel, namePlate } from "./npcs";
import { NPC_ACTION } from "./npc-animation";
import { usePlayerPos } from "./hooks/use-player-pos";
import { RemotePlayers } from "./RemotePlayers";
import { vnHour } from "./world";
import { citySurfaceHeight } from "./city-surface";

const gate = POIS.find((p) => p.code === "cong_xom_vuon")!.at;
// Luồng sáng đặt ngay trong lòng cổng, cách điểm xuất hiện (200, 140) 12 m: vừa ra phố không đứng trong vòng
export const CITY_PORTAL: [number, number] = [gate.x, gate.y + 2];
// NPC vẽ trong bán kính này quanh người chơi (sương mù đã che xa hơn), đỡ tốn lần vẽ nhân vật dựng bằng code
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
  return <primitive object={plate} position={[0, 1.95, 0]} />;
}


/** NPC đang đứng ở POI nào theo giờ VN (null = giờ này không có mặt, vd. Ông Năm câu cá 5–21 giờ). */
function npcPoi(code: string, hour: number): PoiDef | null {
  const n = NPCS.find((x) => x.code === code)!;
  const s = n.schedule.find(
    (x) => x.from === undefined || (hour >= x.from && hour < (x.to ?? 24)),
  );
  return s ? (POIS.find((p) => p.code === s.poi) ?? null) : null;
}

const CityNpc = memo(function CityNpc({
  code,
  name,
  poi,
  active = true,
  bridge,
  labels,
}: {
  code: string;
  name: string;
  poi: PoiDef;
  active?: boolean;
  bridge: GameBridge;
  labels: CityLabels;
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
  const open = (e: ThreeEvent<MouseEvent>) => {
    if (!isVisible()) return;
    e.stopPropagation();
    // server kiểm lại phạm vi khi giao dịch; ở đây chỉ đỡ mở bảng từ xa
    if (
      Math.hypot(playerPos.x - poi.at.x, playerPos.z - poi.at.y) <=
      Math.max(WORLD_CONFIG.npcTalkRange, poi.radius)
    )
      bridge.emit({ type: "openCityPoi", code: poi.code });
  };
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
              <NpcModel code={code} action={near ? NPC_ACTION.GREET : NPC_ACTION.IDLE} isVisible={isVisible} />
            </Suspense>
          </group>
          <CityNpcPlate name={name} subtitle={poi.name} labels={labels} />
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

function CityNpcs({ bridge }: { bridge: GameBridge }) {
  const [hour, setHour] = useState(vnHour);
  const labels = useMemo<CityLabels>(() => new Map(), []);
  useDispose(labels, (cache) => cache.forEach(disposePlate));
  useEffect(() => {
    const id = setInterval(() => setHour(vnHour()), 60_000);
    return () => clearInterval(id);
  }, []);
  return (
    <>
      {shopNpcs.map(({ key, poi }) => (
        <CityNpc key={key} code={poi.npc!} name={NPCS.find((npc) => npc.code === poi.npc)!.name}
          poi={poi} bridge={bridge} labels={labels} />
      ))}
      {scheduledNpcs.map(({ npc, at }) => {
        const scheduled = npcPoi(npc.code, Math.floor(hour));
        const active = !!scheduled && outdoors(scheduled);
        return (
          <CityNpc key={npc.code} code={npc.code} name={npc.name}
            poi={active ? scheduled : at} active={active} bridge={bridge} labels={labels} />
        );
      })}
    </>
  );
}

/** Phím E ngoài phố: mở POI có vùng tương tác đang đứng (gần tâm nhất), trừ Cổng (đi vào luồng sáng để về). */
function PoiKey({ bridge }: { bridge: GameBridge }) {
  const playerPos = usePlayerPos();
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
      const p = { x: playerPos.x, y: playerPos.z };
      const [best] = POIS.filter(
        (x) => x.code !== "cong_xom_vuon" && isNearPoi(p, x.code),
      ).sort(
        (a, b) =>
          Math.min(
            ...[
              a.at,
              ...HANOI_SHOPS.filter((s) => s.code === a.code).map((s) => s.at),
            ].map((at) => Math.hypot(at.x - p.x, at.y - p.y)),
          ) -
          Math.min(
            ...[
              b.at,
              ...HANOI_SHOPS.filter((s) => s.code === b.code).map((s) => s.at),
            ].map((at) => Math.hypot(at.x - p.x, at.y - p.y)),
          ),
      );
      if (best) bridge.emit({ type: "openCityPoi", code: best.code });
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      document.body.style.cursor = "";
    };
  }, [bridge, playerPos]);
  return null;
}

/** Sông Bến Sen: mặt nước ánh trời, sóng nhẹ bằng pháp tuyến nhiễu (không dời đỉnh). */

/** Dải mũi tên 3D trên mặt phố bám theo lộ trình dẫn đường từ CityPoiNav. */
function NavTrail({ bridge }: { bridge: GameBridge }) {
  const [route, setRoute] = useState<{ x: number; y: number }[]>([]);
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);

  useEffect(
    () =>
      bridge.onCommand((c) => c.type === "setNavRoute" && setRoute(c.points)),
    [bridge],
  );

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
    const out: { x: number; y: number; z: number; yaw: number }[] = [];
    for (let i = 1; i < route.length && out.length < 180; i++) {
      const a = route[i - 1]!;
      const b = route[i]!;
      const dx = b.x - a.x;
      const dz = b.y - a.y;
      const len = Math.hypot(dx, dz);
      if (len < 0.5) continue;
      const yaw = Math.atan2(dx, dz);
      for (let d = 1.6; d < len - 0.8 && out.length < 180; d += 3.5) {
        const t = d / len;
        const x = a.x + dx * t;
        const z = a.y + dz * t;
        out.push({ x, y: citySurfaceHeight(x, z) + 0.08, z, yaw });
      }
    }
    return out;
  }, [route]);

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

  useFrame(({ clock }) => {
    if (matRef.current && markers.length > 0) {
      matRef.current.opacity = 0.68 + Math.sin(clock.elapsedTime * 4) * 0.22;
    }
  });

  if (route.length < 2) return null;
  const end = route[route.length - 1]!;
  return (
    <group>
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
      <mesh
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
      </mesh>
    </group>
  );
}

const AMBIENT_WORLD_NPCS = HANOI_AMBIENT_NPCS.map((npc) => ({
  ...npc,
  world: toHanoiWorld({ x: npc.x, y: npc.y }),
}));

/** Người dân phố cổ đi dạo / đứng trò chuyện trên các đoạn phố vắng, chỉ render trong bán kính NPC_DRAW. */
const AmbientNpc = memo(function AmbientNpc({
  npc,
}: {
  npc: HanoiAmbientNpc & { world: { x: number; y: number } };
}) {
  const playerPos = usePlayerPos();
  const { root, admitted } = usePooledNpc(npc.world.x, npc.world.y);
  const isVisible = useCallback(() => root.current?.visible === true, [root]);
  const body = useRef<THREE.Group>(null);
  const look = SAMPLE_LOOKS[npc.look % SAMPLE_LOOKS.length]!;
  const patrolLen = npc.patrol ? Math.hypot(npc.patrol[0], npc.patrol[1]) : 0;

  useFrame(({ clock }, dt) => {
    const g = root.current;
    const b = body.current;
    if (!g?.visible || !b) return;
    if (npc.patrol && patrolLen > 0.2) {
      // Đi qua lại êm dọc đoạn vỉa hè walkable đã kiểm thử
      const speed = 0.95;
      const cycle = (clock.elapsedTime * speed) / patrolLen;
      const tri = 1 - Math.abs((cycle % 2) - 1);
      const dir = cycle % 2 < 1 ? 1 : -1;
      const wx = npc.world.x + npc.patrol[0] * tri;
      const wz = npc.world.y + npc.patrol[1] * tri;
      g.position.set(wx, citySurfaceHeight(wx, wz) + 0.008, wz);
      const want = Math.atan2(npc.patrol[0] * dir, npc.patrol[1] * dir);
      b.rotation.y +=
        Math.atan2(Math.sin(want - b.rotation.y), Math.cos(want - b.rotation.y)) *
        Math.min(1, dt * 6);
    } else {
      const d = Math.hypot(playerPos.x - npc.world.x, playerPos.z - npc.world.y);
      const want =
        d < 5.5
          ? Math.atan2(playerPos.x - npc.world.x, playerPos.z - npc.world.y)
          : npc.facing;
      b.rotation.y +=
        Math.atan2(Math.sin(want - b.rotation.y), Math.cos(want - b.rotation.y)) *
        Math.min(1, dt * 4);
    }
  });

  return (
    <group
      ref={root}
      visible={false}
      position={[
        npc.world.x,
        citySurfaceHeight(npc.world.x, npc.world.y) + 0.008,
        npc.world.y,
      ]}
      userData={{ ambientNpc: npc.id }}
    >
      {admitted && (
        <>
          <group ref={body} rotation-y={npc.facing}>
            <Suspense fallback={null}>
              <Character {...look} action={npc.patrol ? "walk" : "idle"} isVisible={isVisible} />
            </Suspense>
          </group>
          <CityNpcPlate name={npc.name} subtitle={npc.role} />
        </>
      )}
    </group>
  );
});

function AmbientStreetNpcs() {
  return AMBIENT_WORLD_NPCS.map((npc) => <AmbientNpc key={npc.id} npc={npc} />);
}

export function City({
  bridge,
  night = 0,
  maxNear = 24,
  lampLights = 2,
  landmarkRange,
  landmarkShadow,
  streamLandmarks,
  onLandmarkModelsReady,
}: {
  lampLights?: number;
  landmarkRange?: number;
  landmarkShadow?: number;
  streamLandmarks?: boolean;
  onLandmarkModelsReady?: () => void;
  bridge: GameBridge;
  night: number;
  maxNear?: number;
}) {
  const [geometryReady, setGeometryReady] = useState(false);
  const [landmarksReady, setLandmarksReady] = useState(false);
  const onGeometryReady = useCallback(() => setGeometryReady(true), []);
  const onInitialLandmarksReady = useCallback(() => setLandmarksReady(true), []);
  useEffect(() => {
    if (geometryReady && landmarksReady) onLandmarkModelsReady?.();
  }, [geometryReady, landmarksReady, onLandmarkModelsReady]);
  return (
    <>
      <group position={[HANOI_OFFSET.x, 0, HANOI_OFFSET.y]}>
        <HanoiGeometry map={HANOI_MAP} night={night} labDetail="street" onReady={onGeometryReady} />
        <HanoiPerimeter bounds={HANOI_MAP.bounds} />
        <HanoiDetails
          bridge={bridge}
          night={night}
          lampLights={lampLights}
          landmarkRange={landmarkRange}
          landmarkShadow={landmarkShadow}
          streamLandmarks={streamLandmarks}
          onLandmarkModelsReady={onInitialLandmarksReady}
        />
      </group>
      <CityNpcs bridge={bridge} />
      <AmbientStreetNpcs />
      <RemotePlayers bridge={bridge} maxNear={maxNear} outdoors />
      <PoiKey bridge={bridge} />
      <NavTrail bridge={bridge} />
      {/* cửa phòng trong nhà (showroom…): luồng sáng trước cửa, bước vào là vào phòng; NPC đứng trong phòng */}
      {Object.values(INTERIORS).map((r) => {
        // phòng không còn cửa ngoài phố (Hàng Hành giờ dựng thẳng trên bản đồ) thì không vẽ cổng
        const poi = POIS.find((p) => p.code === r.poi);
        if (!poi) return null;
        return (
          <GatePortal
            key={r.poi}
            bridge={bridge}
            at={[poi.at.x, poi.at.y]}
            y={citySurfaceHeight(poi.at.x, poi.at.y)}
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
    </>
  );
}
