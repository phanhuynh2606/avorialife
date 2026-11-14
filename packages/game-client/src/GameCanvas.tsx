// Khung chứa cảnh 3D cho trang chơi (task 19): renderer, ánh sáng theo giờ, mức đồ họa, kênh 2 chiều với HUD.
// shortcut: chỉ dựng sân vườn + nhà + người chơi đứng yên; đất/cây theo API ở task 18, di chuyển ở task 22/23.
import { ChickenCoop } from "./coop";
import { House } from "./house";
import { FARM, Yard } from "./farm";
import { Surroundings } from "./surroundings";
import { Lamps } from "./lamps";
import { Tree } from "./trees";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three/webgpu";
import { Canvas, extend, useFrame, useThree } from "@react-three/fiber";
import { CameraControls } from "@react-three/drei";
import type { GameBridge } from "./bridge";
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

/** Người chơi tạm: cao 1,6 m, ~5 đầu (Art Bible trang 29). */
function Player() {
  return (
    <group position={FARM.spawn}>
      <mesh position={[0, 0.64, 0]} castShadow>
        <capsuleGeometry args={[0.2, 0.86, 4, 12]} />
        <meshStandardMaterial color="#d9915b" roughness={0.8} />
      </mesh>
      <mesh position={[0, 1.43, 0]} castShadow>
        <sphereGeometry args={[0.17, 16, 12]} />
        <meshStandardMaterial color="#f2c9a0" roughness={0.7} />
      </mesh>
    </group>
  );
}

export function GameCanvas({
  bridge,
  forceWebGL = false,
}: {
  bridge: GameBridge;
  forceWebGL?: boolean;
}) {
  const [quality, setQuality] = useState<Quality>("Trung");
  const [hour, setHour] = useState(vnHour);
  useEffect(
    () =>
      bridge.onCommand((cmd) => {
        if (cmd.type === "setQuality") setQuality(cmd.quality);
        if (cmd.type === "setHour") setHour(cmd.hour);
      }),
    [bridge],
  );
  // Ánh sáng đi theo giờ thật, cập nhật mỗi phút
  useEffect(() => {
    const id = setInterval(() => setHour(vnHour()), 60_000);
    return () => clearInterval(id);
  }, []);

  const L = lightAt(hour);
  const Q = QUALITY[quality];
  return (
    <Canvas
      shadows="percentage"
      dpr={Q.dpr}
      camera={{ position: [10, 8, 14], fov: 40, far: 2000 }}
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
      <Yard />
      <Surroundings />
      <Lamps night={L.night} />
      <House position={FARM.house} />
      <Tree kind="starfruit" position={FARM.tree} scale={1.15} />
      <ChickenCoop position={FARM.coop} />
      <Player />
      <CameraControls
        minDistance={4}
        maxDistance={45}
        maxPolarAngle={Math.PI / 2.15}
      />
      <Post aoOn={Q.ao} grade={Q.grade} />
      <Report bridge={bridge} />
    </Canvas>
  );
}
