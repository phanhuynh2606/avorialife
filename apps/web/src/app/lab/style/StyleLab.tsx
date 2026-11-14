"use client";

// Bản thử Bước 0 (trang 29): chốt góc camera, ánh sáng, mức đồ họa và đo FPS trước khi làm asset thật.
// WebGPURenderer: máy có WebGPU chạy WebGPU, không có thì tự lùi về WebGL2 (một bộ code).
// shortcut: nhà/cây khế/nhân vật là khối tạm, thay bằng .glb khi có; không dùng cho game thật.
import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import * as THREE from "three/webgpu";
import {
  ChickenCoop,
  type CoopTier,
  type HouseLevel,
  House,
  Post,
  QUALITY,
  type Quality,
  Sky,
  Tree,
  Lamps,
  Yard,
  Surroundings,
  FARM,
  lightAt,
  vnHour,
} from "@avoria/game-client";
import { Canvas, extend, useFrame, useThree } from "@react-three/fiber";
import { CameraControls, Stats, useGLTF } from "@react-three/drei";

extend(THREE as never);

const CF = "/vendor/cozyfarm";
const STAGES = [
  "Tomato_S1_Seed",
  "Tomato_S2_Sprout",
  "Tomato_S3_Young",
  "Tomato_S4_Growing",
  "Tomato_S5_Flowering",
  "Tomato_S6_Harvest",
  "Tomato_Withered",
] as const;

type CamMode = "Nhân vật" | "Sau lưng" | "Trên cao";
const HIGH_VIEW: [number, number, number, number, number, number] = [
  16, 13, 16, 0, 0, 0,
];

// Lab mở sẵn 30/48 ô để xem cả ô trồng, ô cỏ chưa mua và biển MUA; giai đoạn cố định để so sánh
const UNLOCKED = 30;
const PLOTS = FARM.plots.slice(0, UNLOCKED).map(([x, z], i) => ({
  x,
  z,
  stage: (i * 3 + Math.floor(i / 6)) % STAGES.length,
  turn: ((i * 37) % 4) * (Math.PI / 2),
}));

function useGlbMesh(url: string) {
  const { scene } = useGLTF(url);
  const mesh = scene.children.find(
    (c): c is THREE.Mesh => (c as THREE.Mesh).isMesh,
  )!;
  (mesh.material as THREE.Material).side = THREE.DoubleSide; // lá mỏng cần nhìn được cả 2 mặt
  return mesh;
}

/** Mọi ô cùng mẫu vẽ trong 1 lần: đúng cách vườn thật sẽ vẽ. */
function Instanced({
  url,
  at,
}: {
  url: string;
  at: { x: number; z: number; turn: number }[];
}) {
  const mesh = useGlbMesh(url);
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const o = new THREE.Object3D();
    at.forEach((p, i) => {
      o.position.set(p.x, 0, p.z);
      o.rotation.set(0, p.turn, 0);
      o.updateMatrix();
      ref.current!.setMatrixAt(i, o.matrix);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
  }, [at]);
  if (!at.length) return null;
  return (
    <instancedMesh
      ref={ref}
      args={[mesh.geometry, mesh.material, at.length]}
      castShadow
      receiveShadow
    />
  );
}

// Cây đứng trên mặt ô đất đắp cao 0,14 m của Yard
function Farm() {
  return (
    <group position-y={0.14}>
      {STAGES.map((s, i) => (
        <Instanced
          key={s}
          url={`${CF}/Crops/Tomato/${s}.glb`}
          at={PLOTS.filter((p) => p.stage === i)}
        />
      ))}
    </group>
  );
}

/** Người tạm cao 1,6 m, tỉ lệ ~5 đầu; mỗi bộ phận 1 lần vẽ cho cả đám đông. */
type Lead = { p: THREE.Vector3; dir: THREE.Vector3 };

function Crowd({ count, lead }: { count: number; lead: Lead }) {
  const body = useRef<THREE.InstancedMesh>(null);
  const head = useRef<THREE.InstancedMesh>(null);
  const walkers = useMemo(
    () =>
      Array.from({ length: count }, () => ({
        p: new THREE.Vector3(
          (Math.random() - 0.5) * 20,
          0,
          (Math.random() - 0.5) * 16,
        ),
        t: new THREE.Vector3(),
        speed: 0.8 + Math.random() * 0.7,
      })),
    [count],
  );
  useLayoutEffect(() => {
    if (!count) return;
    const c = new THREE.Color();
    walkers.forEach((_, i) => {
      body.current!.setColorAt(i, c.setHSL(Math.random(), 0.45, 0.55));
      head.current!.setColorAt(i, c.set("#f2c9a0"));
    });
    body.current!.instanceColor!.needsUpdate = true;
    head.current!.instanceColor!.needsUpdate = true;
  }, [walkers, count]);
  const o = useMemo(() => new THREE.Object3D(), []);
  const dir = useMemo(() => new THREE.Vector3(), []);
  useFrame((state, dt) => {
    if (!count) return;
    walkers.forEach((w, i) => {
      if (w.p.distanceTo(w.t) < 0.3)
        w.t.set((Math.random() - 0.5) * 20, 0, (Math.random() - 0.5) * 16);
      dir.copy(w.t).sub(w.p).normalize();
      w.p.addScaledVector(dir, w.speed * Math.min(dt, 0.1));
      if (i === 0) {
        lead.p.copy(w.p);
        lead.dir.lerp(dir, 0.1).normalize(); // camera bám người 0 xoay mượt, không giật khi đổi hướng
      }
      const bob = Math.abs(Math.sin(state.clock.elapsedTime * 6 + i)) * 0.04;
      o.position.set(w.p.x, 0.64 + bob, w.p.z);
      o.rotation.set(0, Math.atan2(dir.x, dir.z), 0);
      o.updateMatrix();
      body.current!.setMatrixAt(i, o.matrix);
      o.position.y = 1.43 + bob;
      o.updateMatrix();
      head.current!.setMatrixAt(i, o.matrix);
    });
    body.current!.instanceMatrix.needsUpdate = true;
    head.current!.instanceMatrix.needsUpdate = true;
  });
  if (!count) return null;
  return (
    <>
      <instancedMesh
        key={`b${count}`}
        ref={body}
        args={[undefined, undefined, count]}
        castShadow
      >
        <capsuleGeometry args={[0.2, 0.86, 4, 10]} />
        <meshStandardMaterial roughness={0.8} />
      </instancedMesh>
      <instancedMesh
        key={`h${count}`}
        ref={head}
        args={[undefined, undefined, count]}
        castShadow
      >
        <sphereGeometry args={[0.17, 14, 10]} />
        <meshStandardMaterial roughness={0.7} />
      </instancedMesh>
    </>
  );
}

/** Góc nhìn nhân vật và sau lưng bám theo người 0; góc trên cao do CameraControls lo. */
function Follow({ mode, lead }: { mode: CamMode; lead: Lead }) {
  const target = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }, dt) => {
    if (mode === "Trên cao") return;
    const k = 1 - Math.exp(-dt * 6);
    if (mode === "Nhân vật") {
      camera.position.copy(lead.p).addScaledVector(lead.dir, 0.25).setY(1.5);
      target.copy(lead.p).addScaledVector(lead.dir, 5).setY(1.3);
    } else {
      camera.position.lerp(
        target.copy(lead.p).addScaledVector(lead.dir, -4).setY(2.4),
        k,
      );
      target.copy(lead.p).setY(1.2);
    }
    camera.lookAt(target);
  });
  return null;
}

function Hud({
  out,
  backend,
  frames,
}: {
  out: React.RefObject<HTMLSpanElement | null>;
  backend: (b: string) => void;
  frames: React.RefObject<number>;
}) {
  const gl = useThree((s) => s.gl) as unknown as THREE.WebGPURenderer;
  // Hiện tên GPU thật để biết trình duyệt đang chạy card rời hay card tích hợp
  useEffect(() => {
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
        i?.description ||
        [i?.vendor, i?.architecture].filter(Boolean).join(" ");
    } else if (b.gl) {
      const ext = b.gl.getExtension("WEBGL_debug_renderer_info");
      gpu = ext ? String(b.gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
    }
    backend(
      `${b.isWebGPUBackend ? "WebGPU" : "WebGL2"} · ${gpu || "không rõ GPU"}`,
    );
  }, [gl, backend]);
  // Ưu tiên 2: đọc sau khi Post đã vẽ xong khung hình
  useFrame(() => {
    frames.current++;
    const r = gl.info.render;
    if (out.current)
      out.current.textContent = `${r.drawCalls} lần vẽ · ${(r.triangles / 1000).toFixed(0)}k tam giác`;
  }, 2);
  return null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function StyleLab() {
  const [hour, setHour] = useState(vnHour);
  const [quality, setQuality] = useState<Quality>("Trung");
  const [forceGL, setForceGL] = useState(false);
  const [backend, setBackend] = useState("…");
  const [crowd, setCrowd] = useState(30);
  // Xem trước hình nâng cấp: nhà cấp 1–3 (HOME_CONFIG), chuồng gà bậc 1–3 (CHICKEN.tiers)
  const [houseLvl, setHouseLvl] = useState<HouseLevel>(1);
  const [coopTier, setCoopTier] = useState<CoopTier>(1);
  const [cam, setCam] = useState<CamMode>("Trên cao");
  const [bench, setBench] = useState<Record<string, string>>({});
  const [running, setRunning] = useState(false);
  const controls = useRef<CameraControls>(null);
  const info = useRef<HTMLSpanElement>(null);
  const frames = useRef(0);
  const lead = useMemo<Lead>(
    () => ({ p: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, 1) }),
    [],
  );
  const L = lightAt(hour);
  // Quay về góc trên cao: đặt lại vị trí sau khi CameraControls vừa gắn lại
  useEffect(() => {
    if (cam === "Trên cao") controls.current?.setLookAt(...HIGH_VIEW, false);
  }, [cam]);
  const Q = QUALITY[quality];

  // Đo chuẩn: cùng góc, cùng giờ, 60 người; bỏ 2 giây đầu (biên dịch shader) rồi lấy FPS trung bình 5 giây
  const runBench = async () => {
    setRunning(true);
    setCam("Trên cao");
    setCrowd(60);
    setHour(9);
    await sleep(100);
    controls.current?.setLookAt(...HIGH_VIEW, false);
    for (const q of Object.keys(QUALITY) as Quality[]) {
      setQuality(q);
      await sleep(2000);
      const f0 = frames.current;
      const t0 = performance.now();
      await sleep(5000);
      const fps = ((frames.current - f0) * 1000) / (performance.now() - t0);
      setBench((b) => ({ ...b, [`${backend} · ${q}`]: fps.toFixed(0) }));
    }
    setQuality("Trung");
    setRunning(false);
  };

  const btn = (active: boolean): React.CSSProperties => ({
    padding: "6px 10px",
    borderRadius: 8,
    border: "1px solid #0003",
    background: active ? "#2f5d3a" : "#fffd",
    color: active ? "#fff" : "#222",
    cursor: "pointer",
    fontSize: 13,
  });
  const chip: React.CSSProperties = {
    fontSize: 12,
    background: "#fffc",
    padding: "4px 8px",
    borderRadius: 6,
  };

  return (
    <div style={{ position: "fixed", inset: 0, background: L.fog }}>
      <Canvas
        key={forceGL ? "gl" : "gpu"}
        shadows="percentage"
        dpr={Q.dpr}
        camera={{ position: [16, 13, 16], fov: 40, far: 2000 }}
        gl={async (props) => {
          const r = new THREE.WebGPURenderer({
            ...(props as object),
            antialias: true,
            forceWebGL: forceGL,
            powerPreference: "high-performance",
          });
          await r.init();
          return r as never;
        }}
      >
        <fog attach="fog" args={[L.fog, 70, 280]} />
        <Sky sun={L.sun} night={L.night} />
        <hemisphereLight args={[L.hemiSky, "#7a9a5a", L.hemi]} />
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
        <React.Suspense fallback={null}>
          <Farm />
        </React.Suspense>
        <Yard unlocked={UNLOCKED} houseLevel={houseLvl} />
        <Surroundings />
        <Lamps night={L.night} />
        <House position={FARM.house} level={houseLvl} />
        <Tree kind="starfruit" position={FARM.tree} scale={1.15} />
        <ChickenCoop position={FARM.coop} tier={coopTier} />
        <Crowd count={Math.max(crowd, 1)} lead={lead} />
        {/* CameraControls ghi đè camera mỗi khung hình kể cả khi tắt, nên chỉ gắn ở góc trên cao */}
        {cam === "Trên cao" && (
          <CameraControls
            ref={controls}
            minDistance={4}
            maxDistance={45}
            maxPolarAngle={Math.PI / 2.15}
          />
        )}
        <Follow mode={cam} lead={lead} />
        <Post aoOn={Q.ao} grade={Q.grade} />
        <Hud out={info} backend={setBackend} frames={frames} />
        <Stats />
      </Canvas>

      <div
        style={{
          position: "absolute",
          left: 12,
          bottom: 12,
          display: "grid",
          gap: 8,
          fontFamily: "system-ui",
        }}
      >
        <div
          style={{
            display: "flex",
            gap: 6,
            flexWrap: "wrap",
            alignItems: "center",
          }}
        >
          {(["Nhân vật", "Sau lưng", "Trên cao"] as CamMode[]).map((k) => (
            <button
              key={k}
              style={btn(cam === k)}
              onClick={() => {
                setCam(k);
              }}
            >
              {k}
            </button>
          ))}
          <label style={chip}>
            {Math.floor(hour)}h
            {String(Math.round((hour % 1) * 60)).padStart(2, "0")}{" "}
            <input
              type="range"
              min={5}
              max={19}
              step={0.25}
              value={Math.min(Math.max(hour, 5), 19)}
              onChange={(e) => setHour(Number(e.target.value))}
              style={{ verticalAlign: "middle" }}
            />
          </label>
          <button style={btn(false)} onClick={() => setHour(vnHour())}>
            Giờ thật
          </button>
        </div>
        <div
          style={{
            display: "flex",
            gap: 6,
            flexWrap: "wrap",
            alignItems: "center",
          }}
        >
          {(Object.keys(QUALITY) as Quality[]).map((k) => (
            <button
              key={k}
              style={btn(quality === k)}
              onClick={() => setQuality(k)}
            >
              Đồ họa {k}
            </button>
          ))}
          <button style={btn(forceGL)} onClick={() => setForceGL(!forceGL)}>
            Ép WebGL2
          </button>
          <span style={chip}>
            Đang chạy: <b>{backend}</b>
          </span>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          {([1, 2, 3] as HouseLevel[]).map((n) => (
            <button key={n} style={btn(houseLvl === n)} onClick={() => setHouseLvl(n)}>
              Nhà cấp {n}
            </button>
          ))}
          {([1, 2, 3] as CoopTier[]).map((n) => (
            <button key={n} style={btn(coopTier === n)} onClick={() => setCoopTier(n)}>
              Chuồng gà bậc {n}
            </button>
          ))}
        </div>
        <div
          style={{
            display: "flex",
            gap: 6,
            flexWrap: "wrap",
            alignItems: "center",
          }}
        >
          {[0, 30, 60].map((n) => (
            <button
              key={n}
              style={btn(crowd === n)}
              onClick={() => setCrowd(n)}
            >
              {n} người
            </button>
          ))}
          <span ref={info} style={chip} />
          <button style={btn(running)} disabled={running} onClick={runBench}>
            {running ? "Đang đo…" : "Đo chuẩn"}
          </button>
        </div>
        {Object.keys(bench).length > 0 && (
          <div
            style={{
              ...chip,
              display: "grid",
              gridTemplateColumns: "auto auto",
              gap: "2px 12px",
            }}
          >
            {Object.entries(bench).map(([k, v]) => (
              <React.Fragment key={k}>
                <span>{k}</span>
                <b>{v} FPS</b>
              </React.Fragment>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
