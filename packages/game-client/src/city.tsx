// Cảnh ngoài phố (task 53 + 23): nền đất, sông Bến Sen, phố tĩnh (cityBuildings), NPC theo lịch giờ VN, người chơi khác,
// luồng sáng "Về Vườn" ở Cổng Xóm Vườn. Bấm NPC hoặc đứng trong vùng POI bấm E → bridge "openCityPoi" cho HUD mở bảng.
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import {
  NPCS,
  POIS,
  WORLD_CONFIG,
  isNearPoi,
  type PoiDef,
} from "@avoria/game-config";
import type { GameBridge } from "./bridge";
import { CityStatic } from "./cityBuildings";
import { Character, SAMPLE_LOOKS } from "./character";
import { GatePortal } from "./gatePortal";
import { namePlate } from "./npcs";
import { usePlayerPos } from "./player";
import { RemotePlayers } from "./RemotePlayers";
import { vnHour } from "./world";
import { citySurfaceHeight } from "./city-surface";

const gate = POIS.find((p) => p.code === "cong_xom_vuon")!.at;
// Luồng sáng đặt ngay trong lòng cổng, cách điểm xuất hiện (200, 140) 12 m: vừa ra phố không đứng trong vòng
export const CITY_PORTAL: [number, number] = [gate.x, gate.y + 2];
// NPC vẽ trong bán kính này quanh người chơi (sương mù đã che xa hơn), đỡ tốn lần vẽ nhân vật dựng bằng code
const NPC_DRAW = 60;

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
  look,
  bridge,
}: {
  code: string;
  name: string;
  poi: PoiDef;
  look: number;
  bridge: GameBridge;
}) {
  const playerPos = usePlayerPos();
  const plate = useMemo(() => namePlate(name, poi.name), [name, poi.name]);
  useEffect(
    () => () => {
      plate.material.map?.dispose();
      plate.material.dispose();
    },
    [plate],
  );
  const body = useRef<THREE.Group>(null);
  // quay mặt nhìn người chơi khi lại gần
  useFrame((_, dt) => {
    const g = body.current;
    if (!g || Math.hypot(playerPos.x - poi.at.x, playerPos.z - poi.at.y) > 8)
      return;
    const want = Math.atan2(playerPos.x - poi.at.x, playerPos.z - poi.at.y);
    g.rotation.y +=
      Math.atan2(Math.sin(want - g.rotation.y), Math.cos(want - g.rotation.y)) *
      Math.min(1, dt * 5);
  });
  const L = SAMPLE_LOOKS[look % SAMPLE_LOOKS.length]!;
  const open = (e: ThreeEvent<MouseEvent>) => {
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
      position={[
        poi.at.x,
        citySurfaceHeight(poi.at.x, poi.at.y) + 0.008,
        poi.at.y,
      ]}
      userData={{ npc: code }}
    >
      <group
        ref={body}
        onClick={open}
        onPointerOver={() => (document.body.style.cursor = "pointer")}
        onPointerOut={() => (document.body.style.cursor = "")}
      >
        <Character appearance={L.appearance} outfit={L.outfit} />
      </group>
      <primitive object={plate} position={[0, 1.95, 0]} />
    </group>
  );
});

function CityNpcs({ bridge }: { bridge: GameBridge }) {
  const playerPos = usePlayerPos();
  const [hour, setHour] = useState(vnHour);
  const [shown, setShown] = useState<string[]>([]);
  useEffect(() => {
    const id = setInterval(() => setHour(vnHour()), 60_000);
    return () => clearInterval(id);
  }, []);
  const placed = useMemo(
    () =>
      NPCS.map((n, i) => ({
        n,
        i,
        poi: npcPoi(n.code, Math.floor(hour)),
      })).filter((x) => x.poi),
    [hour],
  );
  const since = useRef(1);
  useFrame((_, dt) => {
    if ((since.current += dt) < 0.5) return;
    since.current = 0;
    const near = placed
      .filter(
        (x) =>
          Math.hypot(x.poi!.at.x - playerPos.x, x.poi!.at.y - playerPos.z) <
          NPC_DRAW,
      )
      .map((x) => x.n.code);
    setShown((prev) => (prev.join() === near.join() ? prev : near));
  });
  return (
    <>
      {placed
        .filter((x) => shown.includes(x.n.code))
        .map(({ n, i, poi }) => (
          <CityNpc
            key={n.code}
            code={n.code}
            name={n.name}
            poi={poi!}
            look={i + 1}
            bridge={bridge}
          />
        ))}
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
          Math.hypot(a.at.x - p.x, a.at.y - p.y) -
          Math.hypot(b.at.x - p.x, b.at.y - p.y),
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
function River() {
  // shortcut: chưa dùng shader nước theo độ sâu như ao (pond.tsx cần trường độ sâu riêng của ao); sông xa nên màu + bóng là đủ
  return (
    <mesh rotation-x={-Math.PI / 2} position={[480, 0.02, 175]} receiveShadow>
      <planeGeometry args={[260, 40]} />
      <meshStandardMaterial color="#3d7f8f" roughness={0.12} metalness={0.15} />
    </mesh>
  );
}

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

  useEffect(() => () => chevronGeo.dispose(), [chevronGeo]);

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

export function City({
  bridge,
  night,
  maxNear = 24,
}: {
  bridge: GameBridge;
  night: number;
  maxNear?: number;
}) {
  return (
    <>
      {/* nền rộng hơn bản đồ để mép phố không lơ lửng; sương che phần xa */}
      <mesh rotation-x={-Math.PI / 2} position={[300, -0.01, 80]} receiveShadow>
        <planeGeometry args={[900, 460]} />
        <meshStandardMaterial color="#b9b08f" roughness={1} />
      </mesh>
      <River />
      <CityStatic night={night} />
      <CityNpcs bridge={bridge} />
      <RemotePlayers bridge={bridge} maxNear={maxNear} />
      <PoiKey bridge={bridge} />
      <NavTrail bridge={bridge} />
      <GatePortal bridge={bridge} at={CITY_PORTAL} to="farm" />
    </>
  );
}
