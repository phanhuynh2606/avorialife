// Showroom ô tô trong nhà 44 × 30 m: 5 khu (Phổ thông, Tầm trung, Hạng sang, Huyền thoại giữa phòng, Thể thao trên sân khấu cuối),
// lễ tân có Anh Khoa, góc chờ sofa. Toạ độ phòng (x, y) vẽ ra 3D là (x, 0, y). Gần xe hiện bảng giá, E mở bảng mua; ra cửa thì về phố.
import { Environment, RoundedBoxGeometry, useEnvironment } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { use, useCallback, useMemo, useRef, useState } from "react";
import { useShowroomReady } from "../hooks/use-showroom-ready";
import { prepareEnvironment } from "../prepare-environment";
import { SHOWROOM_ENVIRONMENT } from "@avoria/assets-manifest";
import { useDispose } from "../hooks/use-dispose";
import * as THREE from "three/webgpu";
import {
  vehicleCategoryLabel,
  INTERIORS,
  SHOWROOM_FOOTPRINT,
  showroomStand,
  VEHICLES,
  type InteriorSlot,
  type ShowroomDef,
} from "@avoria/game-config";
import { CONTEXT_ACTION, type GameBridge } from "../bridge";
import { useContextInteraction } from "../hooks/use-context-interaction";
import { RemotePlayers } from "../RemotePlayers";
import { VehicleMesh } from "../vehicles";
import {
  KeyPrompt,
  Plant,
  RoomShell,
  Sofa,
  WALL_H,
  ZoneSign,
  useKeyE,
  useRoomDoor,
} from "./shell";

const STAGE_H = 0.26;
const HERO_H = 0.48;
const BRASS = "#c69c65";
const STONE = "#8c8275";
const PLINTH = "#213e41";
const WALNUT = "#744633";
const CARPET = "#305657";
const DIFFUSER = "#ffe2a2";
// đứng trong bán kính này quanh tâm bục thì bảng giá sáng lên, E mở bảng mua
const NEAR = 4.2;
const vnd = (n: number) => n.toLocaleString("vi-VN");
const TIER_COLOR = { basic: "#7a8a6a", mid: "#3f7fb8", luxury: "#8a5cc0", premium: "#d07a1e", legend: "#b8862b" };

/** Bảng thông số đứng trước xe như showroom thật: dải màu hạng, tên, giá Xu/KC, cấp mở. */
function makeSpecBoard(car: string) {
  const v = VEHICLES[car]!;
  const tier = vehicleCategoryLabel(car, v).toLocaleUpperCase("vi-VN");
  const color = TIER_COLOR[v.tier];
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 320;
  const g = c.getContext("2d")!;
  g.fillStyle = PLINTH;
  g.beginPath();
  g.roundRect(0, 0, 512, 320, 22);
  g.fill();
  g.fillStyle = color;
  g.fillRect(28, 28, 6, 32);
  g.textAlign = "left";
  g.textBaseline = "middle";
  g.fillStyle = "#fff";
  g.font = "700 28px 'Be Vietnam Pro', sans-serif";
  g.fillText(tier, 48, 46, 436);
  g.font = "800 43px 'Be Vietnam Pro', sans-serif";
  g.fillText(v.name, 28, 103, 456);
  g.fillStyle = "#f6d194";
  g.font = "800 50px 'Be Vietnam Pro', sans-serif";
  g.fillText(`${vnd(v.priceXu)} Xu`, 28, 170, 456);
  g.fillStyle = "#c9b6ff";
  g.font = "700 36px 'Be Vietnam Pro', sans-serif";
  g.fillText(
    v.priceGems != null ? `${vnd(v.priceGems)} KC` : "Không bán bằng KC",
    28,
    228,
    456,
  );
  g.fillStyle = "#dedbd2";
  g.font = "600 30px 'Be Vietnam Pro', sans-serif";
  g.fillText(
    `Cấp ${v.unlockLevel} · ${Math.round(v.speed * 3.6)} km/h`,
    28,
    282,
    456,
  );
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function makeFloorTiles(w: number, d: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = "#bdb3a7";
  ctx.lineWidth = 1;
  ctx.strokeRect(0, 0, 128, 128);
  const tiles = new THREE.CanvasTexture(canvas);
  tiles.colorSpace = THREE.SRGBColorSpace;
  tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping;
  tiles.repeat.set(w / 4, d / 4);
  tiles.anisotropy = 4;
  return tiles;
}

function SpecStand({ car }: { car: string }) {
  const tex = useMemo(() => makeSpecBoard(car), [car]);
  useDispose(tex, (t) => t.dispose());
  return (
    <group>
      <mesh position-y={0.33}>
        <boxGeometry args={[0.16, 0.66, 0.16]} />
        <meshStandardMaterial color={PLINTH} roughness={0.44} />
      </mesh>
      <mesh position-y={0.025}>
        <boxGeometry args={[0.68, 0.05, SHOWROOM_FOOTPRINT.stand.h]} />
        <meshStandardMaterial color={PLINTH} roughness={0.44} />
      </mesh>
      {/* nghiêng ra sau cho người đứng trước đọc dễ */}
      <group position-y={0.74} rotation-x={-0.38}>
        <mesh>
          <boxGeometry args={[SHOWROOM_FOOTPRINT.stand.w, 0.85, 0.055]} />
          <meshStandardMaterial color={PLINTH} roughness={0.42} />
        </mesh>
        <mesh position-z={0.03}>
          <planeGeometry args={[1.28, 0.8]} />
          <meshBasicMaterial map={tex} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

function Car({
  slot,
  near,
  onStage,
  onReadyChange,
}: {
  slot: InteriorSlot;
  near: boolean;
  onStage: boolean;
  onReadyChange: (slot: InteriorSlot, ready: boolean) => void;
}) {
  const g = useRef<THREE.Group>(null);
  const reportReady = useCallback((ready: boolean) => onReadyChange(slot, ready), [slot, onReadyChange]);
  useFrame((_, dt) => {
    if (slot.spin && g.current) g.current.rotation.y += dt * 0.3;
  });
  const base = onStage ? STAGE_H : 0;
  const legend = VEHICLES[slot.car]?.tier === "legend";
  const platformHeight = legend ? HERO_H : slot.spin ? 0.2 : 0.16;
  const stand = showroomStand(slot, onStage);
  const { platform, heroRadius, rotatingRadius } = SHOWROOM_FOOTPRINT;
  return (
    <group position={[slot.x, base, slot.y]}>
      {slot.spin ? (
        <mesh position-y={platformHeight / 2} receiveShadow>
          <cylinderGeometry
            args={[legend ? 3 : 2.7, legend ? heroRadius : rotatingRadius, platformHeight, 56]}
          />
          <meshStandardMaterial
            color={PLINTH}
            metalness={0.26}
            roughness={0.34}
          />
        </mesh>
      ) : (
        <mesh position={[0, 0.08, 0]} rotation-y={slot.yaw} receiveShadow>
          {/* dài theo thân xe (xe hướng +Z) */}
          <RoundedBoxGeometry
            args={[platform.w, 0.16, platform.h]}
            radius={0.07}
            smoothness={2}
            bevelSegments={2}
          />
          <meshStandardMaterial color={PLINTH} roughness={0.52} />
        </mesh>
      )}
      <group
        ref={g}
        position-y={platformHeight}
        rotation-y={slot.yaw + (legend ? 0.9 : 0)}
      >
        <VehicleMesh kind={slot.car} showroom onReadyChange={reportReady} />
      </group>
      {legend && (
        <group>
          <mesh position-y={0.12}>
            <cylinderGeometry args={[3.108, 3.125, 0.052, 56, 1, true]} />
            <meshStandardMaterial
              color={BRASS}
              roughness={0.38}
              metalness={0.5}
            />
          </mesh>
          <mesh position-y={HERO_H + 0.004} rotation-x={-Math.PI / 2}>
            <ringGeometry args={[2.91, 2.965, 56]} />
            <meshBasicMaterial color={BRASS} />
          </mesh>
          <HeroLight />
        </group>
      )}
      {/* bảng đứng trước mũi xe: xe chéo thì bảng xoay theo (xe xoay tròn thì đứng thẳng) */}
      <group rotation-y={slot.spin ? 0 : slot.yaw}>
        <group position={[stand.x, 0, stand.y]}>
          <SpecStand car={slot.car} />
        </group>
      </group>
      {near && <KeyPrompt y={2.55} text="Xem & mua xe" />}
    </group>
  );
}

function HeroLight() {
  const target = useMemo(() => new THREE.Object3D(), []);
  return (
    <>
      <primitive object={target} />
      <spotLight
        position={[-1.6, WALL_H - 0.27, 1.5]}
        target={target}
        intensity={560}
        distance={14}
        angle={0.51}
        penumbra={0.64}
        color="#fff3e1"
      />
      <pointLight
        position={[2.1, 3.8, -1.8]}
        color="#cfe1ff"
        intensity={95}
        distance={9}
      />
      <mesh position-y={WALL_H - 0.12} rotation-x={Math.PI / 2}>
        <torusGeometry args={[2.2, 0.12, 8, 56]} />
        <meshStandardMaterial color={PLINTH} roughness={0.5} />
      </mesh>
      <mesh position-y={WALL_H - 0.245} rotation-x={Math.PI / 2}>
        <ringGeometry args={[2.14, 2.26, 56]} />
        <meshBasicMaterial color={DIFFUSER} toneMapped={false} />
      </mesh>
    </>
  );
}

function StageBackdrop({ width, center }: { width: number; center: number }) {
  const bayWidth = width / 3;
  return (
    <group position-x={center}>
      <mesh position={[0, 3.5, 0.18]}>
        <boxGeometry args={[width, 7, 0.36]} />
        <meshStandardMaterial color="#292228" roughness={0.72} />
      </mesh>
      {[-1, 0, 1].map((bay) => (
        <group key={bay} position-x={bay * bayWidth}>
          <mesh position={[0, 3.12, 0.5]}>
            <boxGeometry args={[bayWidth - 0.8, 5.75, 0.3]} />
            <meshStandardMaterial
              color={bay === 0 ? "#2d2b34" : "#663d35"}
              roughness={0.76}
            />
          </mesh>
          <mesh position={[0, 5.79, 0.67]}>
            <boxGeometry args={[bayWidth - 1.5, 0.045, 0.035]} />
            <meshBasicMaterial color="#e9b984" toneMapped={false} />
          </mesh>
          {[-1, 1].map((side) => (
            <group key={side} position-x={side * (bayWidth / 2 - 0.64)}>
              <mesh position={[0, 3.12, 0.68]}>
                <boxGeometry args={[0.29, 5.75, 0.23]} />
                <meshStandardMaterial color={WALNUT} roughness={0.62} />
              </mesh>
              <mesh position={[side * -0.06, 3.12, 0.804]}>
                <boxGeometry args={[0.036, 5.4, 0.016]} />
                <meshBasicMaterial color="#d7a36e" toneMapped={false} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
      {[-1, 1].map((side) => (
        <group key={side} position-x={side * (width / 2 - 0.38)}>
          {Array.from({ length: 5 }, (_, i) => (
            <mesh key={i} position={[side * i * 0.24, 3.12, 0.34]}>
              <boxGeometry args={[0.12, 5.75, 0.3]} />
              <meshStandardMaterial color={WALNUT} roughness={0.55} />
            </mesh>
          ))}
        </group>
      ))}
      <ZoneSign name="Thể thao" x={0} y={0.84} h={3.9} size={3.7} />
    </group>
  );
}

/** `code`: mã phòng trong INTERIORS (game-config). */
export function Showroom({
  bridge,
  code,
  onReady,
}: {
  bridge: GameBridge;
  code: string;
  onReady?: () => void;
}) {
  const renderer = useThree(state => state.gl) as unknown as THREE.WebGPURenderer;
  const source = useEnvironment({ files: SHOWROOM_ENVIRONMENT });
  const environment = use(prepareEnvironment(renderer, source));
  const def = INTERIORS[code] as ShowroomDef;
  const onCarReady = useShowroomReady(def.slots, onReady);
  const { w, d, door, stage, counter, table } = def;
  const legend = def.slots.find(
    (slot) => VEHICLES[slot.car]?.tier === "legend",
  );
  const arrivalEnd = legend ? legend.y + 3.5 : stage.y + stage.h;
  const arrivalLength = d - arrivalEnd;
  const arrivalCenter = (arrivalEnd + d) / 2;
  const tiles = useMemo(() => makeFloorTiles(w, d), [w, d]);
  useDispose(tiles, (texture) => texture.dispose());
  const playerPos = useRoomDoor(bridge, code);
  const [near, setNear] = useState<number | null>(null);
  const nearRef = useRef<number | null>(null);
  useFrame(() => {
    const p = { x: playerPos.x, y: playerPos.z };
    let best: number | null = null;
    let bestD = NEAR;
    def.slots.forEach((s, i) => {
      // xe trên sân khấu: đứng dưới mép sân khấu cũng tính là gần
      const sy = s.y < stage.y + stage.h ? stage.y + stage.h : s.y;
      const dist = Math.hypot(s.x - p.x, sy - p.y);
      if (dist < bestD) [best, bestD] = [i, dist];
    });
    if (best !== nearRef.current) setNear((nearRef.current = best));
  });
  const counterDistance = () => Math.hypot(counter.x - playerPos.x, counter.y - playerPos.z);
  const open = () => bridge.emit({ type: "openCityPoi", code: def.poi });
  useKeyE(() => {
    if (nearRef.current !== null || counterDistance() < 3) open();
  });
  useContextInteraction(bridge, () => {
    const slot = nearRef.current === null ? undefined : def.slots[nearRef.current];
    const distance = slot
      ? Math.hypot(slot.x - playerPos.x, Math.max(slot.y, stage.y + stage.h) - playerPos.z)
      : counterDistance();
    if (distance >= (slot ? NEAR : 3)) return null;
    return { id: `showroom:${code}`, kind: CONTEXT_ACTION.SHOWROOM, distance, activate: open };
  });

  return (
    <group>
      {/* phản chiếu môi trường để sơn/kính xe bóng lên thay vì đen đặc */}
      <Environment map={environment.texture} environmentIntensity={0.68} />
      <hemisphereLight args={["#f9e8d7", "#877386", 0.86]} />
      <group position={[door.x, WALL_H, d - 2]}>
        <mesh position-y={-0.09}>
          <boxGeometry args={[3.1, 0.18, 0.28]} />
          <meshStandardMaterial color={PLINTH} roughness={0.48} />
        </mesh>
        <mesh position-y={-0.181} rotation-x={Math.PI / 2}>
          <planeGeometry args={[2.92, 0.16]} />
          <meshBasicMaterial color={DIFFUSER} toneMapped={false} />
        </mesh>
        <pointLight
          position-y={-0.23}
          color={DIFFUSER}
          intensity={225}
          distance={13}
        />
      </group>
      <mesh position={[w / 2, -0.1, d / 2]} receiveShadow>
        <boxGeometry args={[w, 0.2, d]} />
        <meshStandardMaterial color={STONE} map={tiles} roughness={0.46} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[door.x, 0.006, arrivalCenter]}>
        <planeGeometry args={[3.2, arrivalLength]} />
        <meshStandardMaterial color={CARPET} roughness={0.92} />
      </mesh>
      {[-1.58, 1.58].map((edge) => (
        <mesh
          key={edge}
          rotation-x={-Math.PI / 2}
          position={[door.x + edge, 0.009, arrivalCenter]}
        >
          <planeGeometry args={[0.048, arrivalLength]} />
          <meshStandardMaterial
            color={BRASS}
            roughness={0.4}
            metalness={0.24}
          />
        </mesh>
      ))}
      {def.zones
        .filter((z) => z.name !== "Thể thao")
        .map((z) => (
          <group key={z.name}>
            <mesh
              position={[
                z.x + z.w / 2,
                z.name === "Huyền thoại" ? 0.017 : -0.02,
                z.y + z.d / 2,
              ]}
            >
              <boxGeometry args={[z.w, 0.05, z.d]} />
              <meshStandardMaterial
                color={z.name === "Huyền thoại" ? "#315455" : "#c7b5a3"}
                roughness={0.72}
              />
            </mesh>
            <ZoneSign
              name={z.name}
              x={z.x + z.w / 2}
              y={z.name === "Huyền thoại" ? z.y - 0.5 : z.y + 0.6}
              h={z.name === "Huyền thoại" ? 4.6 : 3.4}
            />
          </group>
        ))}
      {/* Sân khấu Thể thao và vách sau. */}
      <mesh
        position={[stage.x + stage.w / 2, STAGE_H / 2, stage.y + stage.h / 2]}
        receiveShadow
      >
        <boxGeometry args={[stage.w, STAGE_H, stage.h]} />
        <meshStandardMaterial
          color={PLINTH}
          metalness={0.18}
          roughness={0.53}
        />
      </mesh>
      <mesh
        position={[
          stage.x + stage.w / 2,
          STAGE_H + 0.02,
          stage.y + stage.h - 0.05,
        ]}
      >
        <boxGeometry args={[stage.w, 0.04, 0.1]} />
        <meshStandardMaterial color={BRASS} metalness={0.4} roughness={0.45} />
      </mesh>
      <StageBackdrop width={stage.w} center={stage.x + stage.w / 2} />
      <RoomShell
        code={code}
        npc="npc_anh_khoa"
        counterLabel="Lễ tân · Anh Khoa"
        backWall="#938174"
        sideWall="#bbb0a1"
      />
      {/* góc chờ: sofa, bàn trà, chậu cây */}
      {def.sofas.map(({ x, y }) => <Sofa key={x} x={x} y={y} />)}
      <mesh position={[table.x + table.w / 2, 0.25, table.y + table.h / 2]}>
        <boxGeometry args={[table.w, 0.5, table.h]} />
        <meshStandardMaterial color="#e9e2d6" roughness={0.25} />
      </mesh>
      {def.plants.map(({ x, y }) => (
        <Plant key={`${x}:${y}`} x={x} y={y} />
      ))}
      {def.slots.map((s, i) => (
        <Car
          key={s.car}
          slot={s}
          near={near === i}
          onStage={s.y < stage.y + stage.h}
          onReadyChange={onCarReady}
        />
      ))}
      <RemotePlayers bridge={bridge} />
    </group>
  );
}
