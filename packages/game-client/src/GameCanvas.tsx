// Khung chứa cảnh 3D cho trang chơi (task 19): renderer, ánh sáng theo giờ, mức đồ họa, kênh 2 chiều với HUD.
// Một Canvas cho cả vườn và phố (`place`): đổi cảnh bên trong để không phải khởi tạo lại WebGPU khi ra/vào phố.
import { DecorLayer } from "./decor";
import { ChickenCoop } from "./coop";
import { Barn } from "./barns";
import { Highlight } from "./highlight";
import { House } from "./house";
import { FARM, Yard } from "./farm";
import { CITY_GATE, Surroundings } from "./surroundings";
import { Lamps } from "./lamps";
import { PondWater } from "./pond";
import { FarmCrops } from "./crops";
import { Tree } from "./trees";
import { PlayerController } from "./player";
import { FarmNpcs } from "./npcs";
import { City } from "./city";
import { GatePortal } from "./gatePortal";
import { Flies, Well } from "./well";
import { Bathhouse } from "./bathhouse";
import type { VehicleKind } from "@avoria/game-config";
import type { Appearance, Outfit } from "./character";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import * as THREE from "three/webgpu";
import {
  Canvas,
  extend,
  useFrame,
  useThree,
  type ThreeEvent,
} from "@react-three/fiber";
import { CameraControls } from "@react-three/drei";
import type { FarmPlotView, FarmTreeView, GameBridge } from "./bridge";
import { usePlayerPos } from "./player";
import { Post, QUALITY, type Quality, Sky, lightAt, vnHour } from "./world";

extend(THREE as never);

/** Nền đang chạy + tên GPU; WebGPU trên Chrome giấu tên card nên có thể rỗng. */
export function rendererInfo(gl: THREE.WebGPURenderer) {
  const b = gl.backend as {
    isWebGPUBackend?: boolean;
    adapter?: {
      info?: { vendor?: string; architecture?: string; description?: string };
    };
    gl?: WebGLRenderingContext;
  };
  let gpu = "";
  if (b.isWebGPUBackend) {
    const i = b.adapter?.info;
    gpu =
      i?.description || [i?.vendor, i?.architecture].filter(Boolean).join(" ");
  } else if (b.gl) {
    const ext = b.gl.getExtension("WEBGL_debug_renderer_info");
    gpu = ext ? String(b.gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
  }
  return {
    backend: b.isWebGPUBackend ? ("WebGPU" as const) : ("WebGL2" as const),
    gpu,
  };
}

function Report({ bridge }: { bridge: GameBridge }) {
  const gl = useThree((s) => s.gl) as unknown as THREE.WebGPURenderer;
  const frames = useRef(0);
  useEffect(() => {
    bridge.emit({ type: "ready", ...rendererInfo(gl) });
    const id = setInterval(() => {
      bridge.emit({
        type: "fps",
        fps: frames.current,
        drawCalls: gl.info.render.drawCalls,
        triangles: gl.info.render.triangles,
      });
      frames.current = 0;
    }, 1000);
    return () => clearInterval(id);
  }, [gl, bridge]);
  useFrame(() => void frames.current++);
  return null;
}

/** Tiến độ lứa quả 0–1 (1 = chín) từ readyAt + cycleSeconds; chưa sở hữu thì không có quả. */
function treeProgress(
  trees: FarmTreeView[] | undefined,
  code: string,
  now: number,
) {
  const t = trees?.find((x) => x.code === code);
  if (!t) return undefined;
  if (!t.owned || !t.readyAt) return -1;
  return Math.min(
    1,
    Math.max(0, 1 - (Date.parse(t.readyAt) - now) / (t.cycleSeconds * 1000)),
  );
}

/**
 * Phần vườn đổi theo server (ruộng, số ô mở, quả khế): giữ trạng thái riêng ở đây để mỗi lần setFarm chỉ vẽ lại
 * nhánh này, không kéo cả cảnh (nhà, ngõ, NPC, đèn, ao) dựng lại → hết giật hình sau mỗi thao tác.
 */
const FarmLayer = memo(function FarmLayer({
  bridge,
  houseLevel,
}: {
  bridge: GameBridge;
  houseLevel: 1 | 2 | 3;
}) {
  const [farm, setFarm] = useState<{
    plots: FarmPlotView[];
    unlocked: number;
    trees: FarmTreeView[];
    skew: number;
  } | null>(null);
  useEffect(
    () =>
      bridge.onCommand((cmd) => {
        if (cmd.type === "setFarm")
          setFarm({ ...cmd, skew: Date.parse(cmd.serverNow) - Date.now() });
      }),
    [bridge],
  );
  const skew = farm?.skew ?? 0;
  const unlocked = farm?.unlocked;
  // Yard (cỏ, rào, ao, cây cảnh…) chỉ đổi khi khai hoang thêm ô: giữ nguyên phần tử để React không đi lại cả cây con
  const yard = useMemo(
    () => <Yard houseLevel={houseLevel} unlocked={unlocked} />,
    [houseLevel, unlocked],
  );
  const clock = useCallback(() => Date.now() + skew, [skew]);
  const openTree = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      bridge.emit({ type: "openTree", code: "tree_starfruit" });
    },
    [bridge],
  );
  return (
    <>
      {yard}
      {farm && (
        <FarmCrops
          bridge={bridge}
          plots={farm.plots}
          unlocked={farm.unlocked}
          clock={clock}
        />
      )}
      <DecorLayer bridge={bridge} />
      {/* bấm cây khế → bảng hái quả; quả lớn dần theo lứa từ server (chưa có dữ liệu thì vẽ quả chín) */}
      <group onClick={openTree}>
        <Tree
          kind="starfruit"
          position={FARM.tree}
          scale={1.15}
          fruit={treeProgress(farm?.trees, "tree_starfruit", clock())}
        />
      </group>
    </>
  );
});

// Phần không đổi theo giờ/chất lượng: giữ nguyên khi kéo thanh giờ hoặc qua mỗi phút (trước đây cả cảnh vẽ lại → giật)
const MSurroundings = memo(Surroundings);
const MHouse = memo(House);
const MCoop = memo(ChickenCoop);
const MBarn = memo(Barn);
const MPlayer = memo(PlayerController);
const MNpcs = memo(FarmNpcs);
const MLamps = memo(Lamps);
const MPond = memo(PondWater);

// Bọc chuồng để bấm vào mở bảng chuồng; stopPropagation để mặt đất không nhận cú bấm đi tới
function BarnClick({
  bridge,
  barn,
  children,
}: {
  bridge: GameBridge;
  barn: "CHICKEN" | "COW" | "PIG";
  children: ReactNode;
}) {
  return (
    <group
      onClick={(e) => {
        e.stopPropagation();
        document.body.style.cursor = "";
        bridge.emit({ type: "openBarn", barn });
      }}
      onPointerOver={() => (document.body.style.cursor = "pointer")}
      onPointerOut={() => (document.body.style.cursor = "")}
    >
      {children}
    </group>
  );
}

// Luồng sáng "Ra Phố" đặt ngay lòng cổng sắt hai cột trắng đối diện ngõ (x = 18.26, z = 25.1)
const FARM_PORTAL: [number, number] = [CITY_GATE.x, CITY_GATE.z - 0.1];
// Về từ phố: đứng trên ngõ trước cổng sắt, ngoài ARM_R (3.5 m) để không bị hút ngược ra phố
const FARM_RETURN: [number, number] = [CITY_GATE.x, 21.0];

/**
 * Nắng + bóng đổ. Ở phố bản đồ dài 600 m nên khung bóng ±20 m đi theo người chơi; trong vườn giữ cố định quanh vườn
 * như cũ (vườn vừa khung, bóng không trôi khi đi).
 */
function Sun({
  follow,
  sun,
  color,
  intensity,
  shadow,
}: {
  follow: boolean;
  sun: [number, number, number];
  color: string;
  intensity: number;
  shadow: number;
}) {
  const light = useRef<THREE.DirectionalLight>(null);
  const playerPos = usePlayerPos();
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const l = light.current;
    if (!l) return;
    scene.add(l.target);
    return () => void scene.remove(l.target);
  }, [scene]);
  useFrame(() => {
    const l = light.current;
    if (!l) return;
    // bước khung bóng theo ô 2 m: dời từng chút mỗi frame làm viền bóng lăn tăn
    const cx = follow ? Math.round(playerPos.x / 2) * 2 : 0,
      cz = follow ? Math.round(playerPos.z / 2) * 2 : 0;
    l.position.set(cx + sun[0], sun[1], cz + sun[2]);
    l.target.position.set(cx, 0, cz);
    l.target.updateMatrixWorld();
  });
  return (
    <directionalLight
      ref={light}
      key={shadow}
      color={color}
      intensity={intensity}
      castShadow={shadow > 0}
      shadow-mapSize={[shadow || 512, shadow || 512]}
      shadow-camera-left={-20}
      shadow-camera-right={20}
      shadow-camera-top={20}
      shadow-camera-bottom={-20}
      shadow-bias={-0.0004}
    />
  );
}

// Chú chó canh vườn dựng đơn giản bằng code, ngồi cạnh cổng vườn khi đã nhận nuôi
function GuardDogMesh({ position }: { position: [number, number, number] }) {
  return (
    <group position={position} rotation-y={0.4}>
      <mesh position={[0, 0.26, 0]} castShadow>
        <boxGeometry args={[0.32, 0.28, 0.56]} />
        <meshStandardMaterial color="#b57a42" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.44, 0.28]} castShadow>
        <boxGeometry args={[0.26, 0.24, 0.26]} />
        <meshStandardMaterial color="#b57a42" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.39, 0.43]} castShadow>
        <boxGeometry args={[0.14, 0.12, 0.12]} />
        <meshStandardMaterial color="#3b2c20" roughness={0.7} />
      </mesh>
      <mesh position={[-0.1, 0.57, 0.24]} castShadow>
        <boxGeometry args={[0.07, 0.12, 0.07]} />
        <meshStandardMaterial color="#7a4c25" roughness={0.85} />
      </mesh>
      <mesh position={[0.1, 0.57, 0.24]} castShadow>
        <boxGeometry args={[0.07, 0.12, 0.07]} />
        <meshStandardMaterial color="#7a4c25" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.34, -0.32]} rotation-x={0.6} castShadow>
        <boxGeometry args={[0.07, 0.07, 0.24]} />
        <meshStandardMaterial color="#b57a42" roughness={0.85} />
      </mesh>
      <mesh position={[-0.1, 0.09, 0.18]} castShadow>
        <boxGeometry args={[0.08, 0.18, 0.08]} />
        <meshStandardMaterial color="#9a6434" roughness={0.85} />
      </mesh>
      <mesh position={[0.1, 0.09, 0.18]} castShadow>
        <boxGeometry args={[0.08, 0.18, 0.08]} />
        <meshStandardMaterial color="#9a6434" roughness={0.85} />
      </mesh>
      <mesh position={[-0.1, 0.09, -0.18]} castShadow>
        <boxGeometry args={[0.08, 0.18, 0.08]} />
        <meshStandardMaterial color="#9a6434" roughness={0.85} />
      </mesh>
      <mesh position={[0.1, 0.09, -0.18]} castShadow>
        <boxGeometry args={[0.08, 0.18, 0.08]} />
        <meshStandardMaterial color="#9a6434" roughness={0.85} />
      </mesh>
    </group>
  );
}

/** `appearance`/`outfit`: ngoại hình + trang phục từ API (bỏ trống = bộ mặc định). */
export const GameCanvas = memo(function GameCanvas({
  bridge,
  forceWebGL = false,
  appearance,
  outfit,
  houseLevel = 1,
  place = "farm",
  citySpawn,
  vehicle,
  fuelM,
  autoRide,
  hasDog = false,
  dirty = false,
  selfPlayerId,
}: {
  bridge: GameBridge;
  forceWebGL?: boolean;
  appearance?: Appearance;
  outfit?: Outfit;
  /** Cấp nhà từ API: nhà, sân gạch, rào và va chạm dựng theo cấp này. */
  houseLevel?: 1 | 2 | 3;
  /** Cảnh đang ở: vườn nhà hoặc ngoài phố. */
  place?: "farm" | "city";
  /** Chỗ đứng ngoài phố server trả trong zone:snapshot (toạ độ bản đồ). */
  citySpawn?: { x: number; y: number };
  /** Xe đang chọn (null = chưa có xe) và số mét còn chạy được. */
  vehicle?: VehicleKind | null;
  fuelM?: number;
  autoRide?: boolean;
  hasDog?: boolean;
  /** Thanh Sạch sẽ dưới ngưỡng bẩn: ruồi bay quanh nhân vật. */
  dirty?: boolean;
  selfPlayerId?: string;
}) {
  // vào vườn lần đầu: giữa sân; vào lại từ phố: đứng cạnh luồng sáng ngoài ngõ
  const [wasCity, setWasCity] = useState(false);
  useEffect(() => {
    if (place === "city") setWasCity(true);
  }, [place]);
  const [quality, setQuality] = useState<Quality>("Trung");
  const [cam, setCam] = useState({ speed: 1, invertY: false });
  const [hour, setHour] = useState(vnHour);
  // Vườn từ server; skew = giờ server − giờ máy lúc nhận, để tiến độ lớn theo giờ server
  useEffect(
    () =>
      bridge.onCommand((cmd) => {
        if (cmd.type === "setQuality") setQuality(cmd.quality);
        if (cmd.type === "setCamera") setCam({ speed: cmd.speed, invertY: cmd.invertY });
      }),
    [bridge],
  );
  // Ánh sáng đi theo giờ thật, cập nhật mỗi phút
  useEffect(() => {
    const id = setInterval(() => setHour(vnHour()), 60_000);
    return () => clearInterval(id);
  }, []);

  const L = lightAt(hour);
  // độ tối làm tròn 0,02: ban ngày luôn 0 nên đèn/NPC/ao không vẽ lại; chạng vạng chỉ đổi theo bậc nhỏ
  const night = Math.round(L.night * 50) / 50;
  const Q = QUALITY[quality];
  return (
    <Canvas
      shadows="percentage"
      dpr={Q.dpr}
      camera={{ position: [10, 8, 14], fov: 40, near: 0.35, far: 750 }}
      style={{ background: L.fog }}
      gl={async (props) => {
        const r = new THREE.WebGPURenderer({
          ...(props as object),
          antialias: true,
          forceWebGL,
          powerPreference: "high-performance",
        });
        await r.init();
        return r as never;
      }}
    >
      {/* Ngoài phố rộng 450×772 m: fog dịu 110–380 m vừa trong rõ trong phố & Hồ Gươm vừa làm mềm mép chân trời. */}
      <color attach="background" args={[L.fog]} />
      <fog
        attach="fog"
        args={[
          L.fog,
          place === "city" ? 110 : 65,
          place === "city" ? 380 : 280,
        ]}
      />
      <Sky sun={L.sun} night={L.night} />
      {/* Trời xanh lạnh rọi vùng bóng, nắng ấm từ mặt trời: tách sáng-tối như cảnh thật */}
      <hemisphereLight args={[L.hemiSky, "#6f7f52", L.hemi]} />
      <Sun
        follow={place === "city"}
        sun={L.sun}
        color={L.color}
        intensity={L.intensity}
        shadow={Q.shadow}
      />
      {place === "city" ? (
        <>
          <City
            bridge={bridge}
            night={night}
            maxNear={quality === "Thấp" ? 12 : quality === "Cao" ? 40 : 24}
            lampLights={quality === "Thấp" ? 0 : quality === "Cao" ? 6 : 2}
          />
          <MPlayer
            key="city"
            mode="city"
            vehicle={vehicle}
            fuelM={fuelM}
            autoRide={autoRide}
            spawn={citySpawn ? [citySpawn.x, citySpawn.y] : undefined}
            appearance={appearance}
            outfit={outfit}
            bridge={bridge}
            selfPlayerId={selfPlayerId}
          />
        </>
      ) : (
        <>
          <FarmLayer bridge={bridge} houseLevel={houseLevel} />
          <MSurroundings night={night} />
          <MLamps night={night} />
          <MPond reflect={quality !== "Thấp"} night={night} />
          <MHouse position={FARM.house} level={houseLevel} />
          <BarnClick bridge={bridge} barn="CHICKEN">
            <MCoop position={FARM.coop} />
          </BarnClick>
          <BarnClick bridge={bridge} barn="COW">
            <MBarn kind="cow" position={FARM.cowBarn} rotY={Math.PI} />
          </BarnClick>
          <BarnClick bridge={bridge} barn="PIG">
            <MBarn kind="pig" position={FARM.pigSty} />
          </BarnClick>
          <MNpcs bridge={bridge} night={night} />
          {hasDog && <GuardDogMesh position={[-2.8, 0, 16.2]} />}
          <Well bridge={bridge} position={FARM.well} />
          <Bathhouse bridge={bridge} position={FARM.bath} />
          <Highlight bridge={bridge} />
          <GatePortal bridge={bridge} at={FARM_PORTAL} to="city" />
          <MPlayer
            key="farm"
            spawn={wasCity ? FARM_RETURN : undefined}
            spawnYaw={Math.PI}
            appearance={appearance}
            outfit={outfit}
            houseLevel={houseLevel}
            bridge={bridge}
          />
        </>
      )}
      {dirty && <Flies />}
      {/* makeDefault: PlayerController lấy controls để bám theo nhân vật */}
      <CameraControls
        makeDefault
        minDistance={2.5}
        azimuthRotateSpeed={cam.speed}
        polarRotateSpeed={cam.invertY ? -cam.speed : cam.speed}
        maxDistance={20}
        maxPolarAngle={Math.PI / 2.15}
      />
      <Post aoOn={Q.ao} grade={Q.grade} />
      <Report bridge={bridge} />
    </Canvas>
  );
});
