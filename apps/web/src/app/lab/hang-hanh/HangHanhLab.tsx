"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three/webgpu";
import { Canvas, extend, useFrame, useThree } from "@react-three/fiber";
import { HangHanhPost, HangHanhScene, initKtx2Loader } from "@avoria/game-client";

extend(THREE as never);

interface ViewPreset {
  id: string;
  label: string;
  pos: [number, number, number];
  yaw: number;
  pitch: number;
}

const VIEWS: readonly ViewPreset[] = [
  { id: "street", label: "Phố cổ (1,7 m)", pos: [0.2, 1.7, 8], yaw: 0, pitch: -0.02 },
  { id: "alleyMouth", label: "Đầu Ngõ 42", pos: [-1.8, 1.7, -21.0], yaw: Math.PI * 0.42, pitch: -0.03 },
  { id: "inAlley", label: "Trong Ngõ 42", pos: [-14.0, 1.7, -22.6], yaw: Math.PI * 0.5, pitch: -0.02 },
  { id: "closeup", label: "Cận mặt tiền (3 m)", pos: [-2.8, 1.7, -8.5], yaw: Math.PI * 0.45, pitch: 0.04 },
  { id: "lake", label: "Bờ Hồ & Tháp Rùa", pos: [-9.5, 1.7, 25.4], yaw: -Math.PI * 0.86, pitch: -0.02 },
  { id: "aerial", label: "Từ trên xuống", pos: [0, 56, 22], yaw: 0, pitch: -0.98 },
];

interface PerfStats {
  backend: string;
  fps: number;
  draws: number;
  tris: number;
}

function WalkCamera({ preset }: { preset: ViewPreset }) {
  const { camera, gl } = useThree();
  const state = useRef({ yaw: preset.yaw, pitch: preset.pitch, keys: new Set<string>(), dragging: false, lx: 0, ly: 0 });

  useEffect(() => {
    camera.position.set(...preset.pos);
    state.current.yaw = preset.yaw;
    state.current.pitch = preset.pitch;
  }, [camera, preset]);

  useEffect(() => {
    const dom = gl.domElement;
    const onDown = (e: PointerEvent) => {
      state.current.dragging = true;
      state.current.lx = e.clientX;
      state.current.ly = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!state.current.dragging) return;
      state.current.yaw -= (e.clientX - state.current.lx) * 0.0045;
      state.current.pitch = Math.max(-1.48, Math.min(0.65, state.current.pitch - (e.clientY - state.current.ly) * 0.004));
      state.current.lx = e.clientX;
      state.current.ly = e.clientY;
    };
    const onWheel = (e: WheelEvent) => {
      camera.position.y = Math.max(1.7, Math.min(120, camera.position.y + e.deltaY * 0.04));
    };
    const onUp = () => (state.current.dragging = false);
    const onKeyDown = (e: KeyboardEvent) => state.current.keys.add(e.code);
    const onKeyUp = (e: KeyboardEvent) => state.current.keys.delete(e.code);
    dom.addEventListener("pointerdown", onDown);
    dom.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      dom.removeEventListener("pointerdown", onDown);
      dom.removeEventListener("wheel", onWheel);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [gl, camera]);

  useFrame((_, dt) => {
    const s = state.current;
    const isAerial = camera.position.y > 4;
    const speed = (s.keys.has("ShiftLeft") ? 18 : isAerial ? 14 : 4.5) * Math.min(dt, 0.05);
    const fwdX = -Math.sin(s.yaw);
    const fwdZ = -Math.cos(s.yaw);
    const rgtX = Math.cos(s.yaw);
    const rgtZ = -Math.sin(s.yaw);
    let dx = 0;
    let dz = 0;
    if (s.keys.has("KeyW") || s.keys.has("ArrowUp")) { dx += fwdX; dz += fwdZ; }
    if (s.keys.has("KeyS") || s.keys.has("ArrowDown")) { dx -= fwdX; dz -= fwdZ; }
    if (s.keys.has("KeyD") || s.keys.has("ArrowRight")) { dx += rgtX; dz += rgtZ; }
    if (s.keys.has("KeyA") || s.keys.has("ArrowLeft")) { dx -= rgtX; dz -= rgtZ; }
    if (s.keys.has("KeyE")) camera.position.y = Math.min(120, camera.position.y + speed);
    if (s.keys.has("KeyQ")) camera.position.y = Math.max(1.7, camera.position.y - speed);
    const len = Math.hypot(dx, dz);
    if (len > 0) {
      camera.position.x = Math.max(-70, Math.min(70, camera.position.x + (dx / len) * speed));
      camera.position.z = Math.max(-75, Math.min(100, camera.position.z + (dz / len) * speed));
    }
    camera.rotation.order = "YXZ";
    camera.rotation.y = s.yaw;
    camera.rotation.x = s.pitch;
  });
  return null;
}

function PerfReporter({ onStats }: { onStats: (s: PerfStats) => void }) {
  const gl = useThree((s) => s.gl) as unknown as THREE.WebGPURenderer;
  const frames = useRef(0);
  useFrame(() => void frames.current++);
  useEffect(() => {
    const backend = (gl.backend as { isWebGPUBackend?: boolean })?.isWebGPUBackend ? "WebGPU" : "WebGL2";
    const id = setInterval(() => {
      onStats({ backend, fps: frames.current, draws: gl.info.render.drawCalls, tris: gl.info.render.triangles });
      frames.current = 0;
    }, 1000);
    return () => clearInterval(id);
  }, [gl, onStats]);
  return null;
}

export default function HangHanhLab() {
  const [hour, setHour] = useState(14.5);
  const [bloomOn, setBloomOn] = useState(true);
  const [paletteLevels, setPaletteLevels] = useState(0);
  const [forceWebGL, setForceWebGL] = useState(false);
  const [preset, setPreset] = useState<ViewPreset>(VIEWS[0]!);
  const [stats, setStats] = useState<PerfStats>({ backend: "...", fps: 0, draws: 0, tris: 0 });
  const [hudOpen, setHudOpen] = useState(true);

  return (
    <main style={{ position: "fixed", inset: 0, background: "#101828", overflow: "hidden" }}>
      <Canvas
        key={forceWebGL ? "gl" : "gpu"}
        shadows="percentage"
        dpr={[1, 1.5]}
        camera={{ fov: 48, near: 0.25, far: 400 }}
        gl={async (props) => {
          const r = new THREE.WebGPURenderer({ ...(props as object), antialias: true, forceWebGL, powerPreference: "high-performance" });
          await r.init();
          initKtx2Loader(r);
          return r as never;
        }}
      >
        <HangHanhScene hour={hour} />
        <WalkCamera preset={preset} />
        <HangHanhPost hour={hour} bloomOn={bloomOn} paletteLevels={paletteLevels} />
        <PerfReporter onStats={setStats} />
      </Canvas>

      <div style={{ position: "fixed", top: 12, left: 12, zIndex: 10, fontFamily: "system-ui, sans-serif", color: "#f6efe2" }}>
        <div style={{ background: "rgba(18,22,30,0.82)", backdropFilter: "blur(8px)", padding: "10px 14px", borderRadius: 10, border: "1px solid rgba(255,220,160,0.22)", minWidth: 270 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <strong style={{ fontSize: 14 }}>Lab Phố cổ Hàng Hành</strong>
            <button onClick={() => setHudOpen((v) => !v)} style={btnStyle}>{hudOpen ? "Ẩn" : "Mở"}</button>
          </div>
          <div style={{ fontSize: 12, marginTop: 4, color: "#ffd88a" }}>
            {stats.backend} · <b>{stats.fps} FPS</b> · <b>{stats.draws} draws</b> · <b>{stats.tris.toLocaleString()} tris</b>
          </div>

          {hudOpen && (
            <>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                {VIEWS.map((v) => (
                  <button
                    key={v.id}
                    onClick={() => setPreset({ ...v })}
                    style={{ ...btnStyle, background: preset.id === v.id ? "#c87b2e" : "rgba(255,255,255,0.1)" }}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                <button onClick={() => setHour(14.5)} style={btnStyle}>Ngày 14:30</button>
                <button onClick={() => setHour(17.5)} style={btnStyle}>Hoàng hôn</button>
                <button onClick={() => setHour(20.5)} style={btnStyle}>Đêm 20:30</button>
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, marginTop: 8 }}>
                Giờ: {Math.floor(hour)}:00
                <input type="range" min={6} max={23} step={0.5} value={hour} onChange={(e) => setHour(Number(e.target.value))} style={{ flex: 1 }} />
              </label>
              <div style={{ display: "flex", gap: 12, fontSize: 12, marginTop: 6 }}>
                <label><input type="checkbox" checked={bloomOn} onChange={(e) => setBloomOn(e.target.checked)} /> Bloom HDR</label>
                <label><input type="checkbox" checked={forceWebGL} onChange={(e) => setForceWebGL(e.target.checked)} /> WebGL2</label>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, marginTop: 6 }}>
                <span>Palette:</span>
                {([["Tắt", 0], ["Nhẹ (24)", 24], ["Stylized (12)", 12]] as const).map(([label, lv]) => (
                  <button
                    key={label}
                    onClick={() => setPaletteLevels(lv)}
                    style={{ ...btnStyle, background: paletteLevels === lv ? "#c87b2e" : "rgba(255,255,255,0.1)" }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div style={{ fontSize: 11, opacity: 0.72, marginTop: 6 }}>WASD di chuyển · Q/E hoặc cuộn chuột lên/xuống · Kéo chuột xoay</div>
            </>
          )}
        </div>
      </div>
    </main>
  );
}

const btnStyle: React.CSSProperties = {
  background: "rgba(255,255,255,0.12)",
  color: "#fff",
  border: "1px solid rgba(255,255,255,0.18)",
  borderRadius: 6,
  padding: "4px 8px",
  fontSize: 12,
  cursor: "pointer",
};
