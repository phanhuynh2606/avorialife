// Khung chứa cảnh 3D cho trang chơi (task 19): renderer, ánh sáng theo giờ, mức đồ họa, kênh 2 chiều với HUD.
// shortcut: đất/cây chưa theo API (task 18); người chơi đi trong vườn + ngõ, chưa gửi vị trí realtime.
import { ChickenCoop } from "./coop";
import { Barn } from "./barns";
import { Highlight } from "./highlight";
import { House } from "./house";
import { FARM, Yard } from "./farm";
import { Surroundings } from "./surroundings";
import { Lamps } from "./lamps";
import { PondWater } from "./pond";
import { FarmCrops } from "./crops";
import { Tree } from "./trees";
import { PlayerController } from "./player";
import { FarmNpcs } from "./npcs";
import type { Appearance, Outfit } from "./character";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three/webgpu";
import { Canvas, extend, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { CameraControls } from "@react-three/drei";
import type { FarmPlotView, FarmTreeView, GameBridge } from "./bridge";
import {
  Post,
  QUALITY,
  type Quality,
  Sky,
  lightAt,
  vnHour,
} from "./world";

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
      bridge.emit({ type: "fps", fps: frames.current });
      frames.current = 0;
    }, 1000);
    return () => clearInterval(id);
  }, [gl, bridge]);
  useFrame(() => void frames.current++);
  return null;
}

/** Tiến độ lứa quả 0–1 (1 = chín) từ readyAt + cycleSeconds; chưa sở hữu thì không có quả. */
function treeProgress(trees: FarmTreeView[] | undefined, code: string, now: number) {
  const t = trees?.find((x) => x.code === code);
  if (!t) return undefined;
  if (!t.owned || !t.readyAt) return -1;
  return Math.min(1, Math.max(0, 1 - (Date.parse(t.readyAt) - now) / (t.cycleSeconds * 1000)));
}

/**
 * Phần vườn đổi theo server (ruộng, số ô mở, quả khế): giữ trạng thái riêng ở đây để mỗi lần setFarm chỉ vẽ lại
 * nhánh này, không kéo cả cảnh (nhà, ngõ, NPC, đèn, ao) dựng lại → hết giật hình sau mỗi thao tác.
 */
const FarmLayer = memo(function FarmLayer({ bridge, houseLevel }: { bridge: GameBridge; houseLevel: 1 | 2 | 3 }) {
  const [farm, setFarm] = useState<{ plots: FarmPlotView[]; unlocked: number; trees: FarmTreeView[]; skew: number } | null>(null);
  useEffect(
    () =>
      bridge.onCommand((cmd) => {
        if (cmd.type === "setFarm") setFarm({ ...cmd, skew: Date.parse(cmd.serverNow) - Date.now() });
      }),
    [bridge],
  );
  const skew = farm?.skew ?? 0;
  const unlocked = farm?.unlocked;
  // Yard (cỏ, rào, ao, cây cảnh…) chỉ đổi khi khai hoang thêm ô: giữ nguyên phần tử để React không đi lại cả cây con
  const yard = useMemo(() => <Yard houseLevel={houseLevel} unlocked={unlocked} />, [houseLevel, unlocked]);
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
      {farm && <FarmCrops bridge={bridge} plots={farm.plots} unlocked={farm.unlocked} clock={clock} />}
      {/* bấm cây khế → bảng hái quả; quả lớn dần theo lứa từ server (chưa có dữ liệu thì vẽ quả chín) */}
      <group onClick={openTree}>
        <Tree kind="starfruit" position={FARM.tree} scale={1.15} fruit={treeProgress(farm?.trees, "tree_starfruit", clock())} />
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
function BarnClick({ bridge, barn, children }: { bridge: GameBridge; barn: "CHICKEN" | "COW" | "PIG"; children: ReactNode }) {
  return (
    <group
      onClick={(e) => { e.stopPropagation(); document.body.style.cursor = ""; bridge.emit({ type: "openBarn", barn }); }}
      onPointerOver={() => (document.body.style.cursor = "pointer")}
      onPointerOut={() => (document.body.style.cursor = "")}
    >
      {children}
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
}: {
  bridge: GameBridge;
  forceWebGL?: boolean;
  appearance?: Appearance;
  outfit?: Outfit;
  /** Cấp nhà từ API: nhà, sân gạch, rào và va chạm dựng theo cấp này. */
  houseLevel?: 1 | 2 | 3;
}) {
  const [quality, setQuality] = useState<Quality>("Trung");
  const [hour, setHour] = useState(vnHour);
  // Vườn từ server; skew = giờ server − giờ máy lúc nhận, để tiến độ lớn theo giờ server
  useEffect(
    () =>
      bridge.onCommand((cmd) => {
        if (cmd.type === "setQuality") setQuality(cmd.quality);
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
      camera={{ position: [10, 8, 14], fov: 40, near: 0.35, far: 450 }}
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
      {/* Sương bắt từ 45 m: vườn hàng xóm và dải phố xa nhạt dần thành bóng xanh xám (phối cảnh khí quyển) */}
      <fog attach="fog" args={[L.fog, 45, 240]} />
      <Sky sun={L.sun} night={L.night} />
      {/* Trời xanh lạnh rọi vùng bóng, nắng ấm từ mặt trời: tách sáng-tối như cảnh thật */}
      <hemisphereLight args={[L.hemiSky, "#6f7f52", L.hemi]} />
      <directionalLight
        key={Q.shadow}
        position={L.sun}
        color={L.color}
        intensity={L.intensity}
        castShadow={Q.shadow > 0}
        shadow-mapSize={[Q.shadow || 512, Q.shadow || 512]}
        shadow-camera-left={-20}
        shadow-camera-right={20}
        shadow-camera-top={20}
        shadow-camera-bottom={-20}
        shadow-bias={-0.0004}
      />
      <FarmLayer bridge={bridge} houseLevel={houseLevel} />
      <MSurroundings night={night} />
      <MLamps night={night} />
      <MPond reflect={quality !== "Thấp"} night={night} />
      <MHouse position={FARM.house} level={houseLevel} />
      <BarnClick bridge={bridge} barn="CHICKEN"><MCoop position={FARM.coop} /></BarnClick>
      <BarnClick bridge={bridge} barn="COW"><MBarn kind="cow" position={FARM.cowBarn} rotY={Math.PI} /></BarnClick>
      <BarnClick bridge={bridge} barn="PIG"><MBarn kind="pig" position={FARM.pigSty} /></BarnClick>
      <MNpcs bridge={bridge} night={night} />
      <Highlight bridge={bridge} />
      <MPlayer appearance={appearance} outfit={outfit} houseLevel={houseLevel} bridge={bridge} />
      {/* makeDefault: PlayerController lấy controls để bám theo nhân vật */}
      <CameraControls
        makeDefault
        minDistance={2.5}
        maxDistance={20}
        maxPolarAngle={Math.PI / 2.15}
      />
      <Post aoOn={Q.ao} grade={Q.grade} />
      <Report bridge={bridge} />
    </Canvas>
  );
});
