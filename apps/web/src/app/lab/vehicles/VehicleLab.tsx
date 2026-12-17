"use client";

// Bộ xe đã chốt (file đã nén, đúng mét, bánh chạm đất); cột xám cao 1,7 m để so tỉ lệ người
import { Canvas, extend, useThree } from "@react-three/fiber";
import { Environment, OrbitControls, useEnvironment } from "@react-three/drei";
import { use, useEffect, useLayoutEffect, useState } from "react";
import { finishSamples, previewFinishes } from "./preview-finishes";
import { openCabin } from "./open-cabin";
import * as THREE from "three/webgpu";

import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import {
  prepareEnvironment,
  SHOWROOM_ENVIRONMENT,
} from "@avoria/game-client/environment";
import { Component, Suspense, type ReactNode } from "react";
import { DrivePanel, FalcoDrive, useDriveControls } from "./FalcoDrive";
import styles from "./VehicleLab.module.css";

extend(THREE as never);

const GROUPS = [
  [
    "Xe máy",
    [
      ["xm1_co_ban_xe_dap", "Cơ bản · Xe đạp"],
      ["xm2_trung_binh_xe_cub", "Trung bình · Xe cub"],
      ["xm3_sang_moto_classic", "Sang · Moto classic"],
      ["xm4_cao_cap_xe_phuot", "Cao cấp · Xe phượt"],
    ],
  ],
  [
    "Ô tô",
    [
      ["oto1_co_ban_hatchback", "Cơ bản · Hatchback"],
      ["oto2_trung_binh_jeep", "Trung bình · Jeep"],
      ["oto2_trung_binh_muscle", "Trung bình · Muscle"],
      ["oto3_sang_suv_vuong", "Sang · SUV vuông"],
      ["oto3_sang_sedan_dien", "Sang · Sedan điện"],
      ["oto4_cao_cap_sieu_xe_cam", "Cao cấp · Siêu xe cam"],
      ["oto4_cao_cap_coupe_bac", "Cao cấp · Coupe bạc"],
      ["oto4_cao_cap_the_thao_do", "Cao cấp · Thể thao đỏ"],
      ["oto5_huyen_thoai_xe_co_1936", "Huyền thoại · Xe cổ 1936"],
    ],
  ],
  [
    "NPC (không bán)",
    ["2", "3", "4", "7", "8", "9", "10"].map((n) => [
      `npc_lp${n}`,
      `NPC #${n}`,
    ]),
  ],
] as const;

const candidates = [
  ["falco", "Falco R · nhẹ"],
  ["falco-detail", "Falco R · chi tiết"],
  ["falco-cabin", "Falco R · ghế lái"],
  ["corsa", "Corsa 6S"],
  ["strale", "Strale 82"],
  ["livia", "Livia Turismo"],
  ["rocca", "Rocca Q4"],
  ["borgo", "Borgo Furgone"],
] as const;
const current = [
  "supercar",
  "supercar_ev",
  "sport",
  "coupe",
  "muscle",
  "car_hatchback",
  "jeep",
  "sedan_ev",
  "suv",
  "fullsize-suv",
  "bicycle",
  "ebike",
  "classic",
  "adventure",
  "moto_classic",
  "scooter_ev",
];
const draco = new DRACOLoader().setDecoderPath(
  "https://www.gstatic.com/draco/versioned/decoders/1.5.7/",
);

function dispose(scene: THREE.Group) {
  const materials = new Set<THREE.Material>();
  const geometries = new Set<THREE.BufferGeometry>();
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      geometries.add(o.geometry);
      for (const m of [o.material].flat()) materials.add(m);
    }
  });
  for (const g of geometries) g.dispose();
  for (const m of materials) {
    for (const v of Object.values(m))
      if (v instanceof THREE.Texture) {
        v.dispose();
        if (
          typeof ImageBitmap !== "undefined" &&
          v.image instanceof ImageBitmap
        )
          v.image.close();
      }
    m.dispose();
  }
}

const doors = {
  door_driver: "cửa lái",
  door_passenger: "cửa phụ",
  door_rear_driver: "cửa sau trái",
  door_rear_passenger: "cửa sau phải",
} as const;
type Door = keyof typeof doors;
const doorKeys = Object.keys(doors) as Door[];

function Model({
  id,
  doorAngle,
  onDoors,
  preview,
  url,
  onInfo,
  onOriginal,
  angle,
  paint,
  lights,
  open,
}: {
  id: string;
  preview?: string;
  url: string;
  onInfo: (s: string) => void;
  onOriginal: (s: string) => void;
  angle: number;
  paint: string;
  lights: boolean;
  doorAngle: number;
  onDoors: (keys: Door[]) => void;
  open: Partial<Record<Door, boolean>>;
}) {
  const invalidate = useThree((s) => s.invalidate);
  const [scene, setScene] = useState<THREE.Group>();
  useLayoutEffect(() => {
    if (!scene) return;
    const restore = preview ? previewFinishes(scene, preview) : undefined;
    invalidate();
    return restore;
  }, [scene, preview, invalidate]);
  useEffect(() => {
    const abort = new AbortController();
    let loaded: THREE.Group | undefined;
    onInfo("Đang tải…");
    async function load() {
      const res = await fetch(url, { signal: abort.signal });
      if (!res.ok) throw Error(String(res.status));
      const bytes = await res.arrayBuffer();
      const loader = new GLTFLoader()
        .setDRACOLoader(draco)
        .setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.parseAsync(bytes, "");
      if (abort.signal.aborted) {
        dispose(gltf.scene);
        return;
      }
      loaded = gltf.scene;
      onDoors(doorKeys.filter((key) => loaded?.getObjectByName(key)));
      const original = loaded.getObjectByName("body")?.userData.paint;
      if (typeof original === "string") onOriginal(original);
      let tris = 0;
      loaded.traverse((o) => {
        if (o instanceof THREE.Mesh)
          tris +=
            (o.geometry.index?.count ?? o.geometry.attributes.position.count) /
            3;
      });
      const size = new THREE.Box3()
        .setFromObject(loaded)
        .getSize(new THREE.Vector3());
      onInfo(
        [
          bytes.byteLength.toLocaleString("vi-VN") + " byte",
          tris.toLocaleString("vi-VN") + " tam giác",
          size
            .toArray()
            .map((x) => x.toFixed(2))
            .join(" × ") + " m",
        ].join(" · "),
      );
      setScene(loaded);
    }
    // StrictMode may unmount the viewer before the first request.
    Promise.resolve()
      .then(() => {
        return abort.signal.aborted ? undefined : load();
      })
      .catch(() => {
        if (!abort.signal.aborted)
          onInfo("Không tải được mẫu. Kiểm tra GLB và bộ giải mã.");
      });
    return () => {
      abort.abort();
      if (loaded) dispose(loaded);
    };
  }, [url, onInfo, onOriginal, onDoors]);
  useEffect(() => {
    const wheel = scene?.getObjectByName("steering_wheel");
    if (wheel) {
      wheel.rotation.z = angle;
      invalidate();
    }
  }, [angle, scene, invalidate]);
  useLayoutEffect(() => {
    if (!scene) return;
    for (const key of doorKeys) {
      const door = scene.getObjectByName(key);
      if (door)
        door.rotation.y = open[key]
          ? doorAngle * (key.endsWith("driver") ? -1 : 1)
          : 0;
    }
    invalidate();
    return doorKeys.some((key) => open[key])
      ? openCabin(scene, id === "sedan-four" ? "sedan_ev" : id)
      : undefined;
  }, [scene, id, open, doorAngle, invalidate]);
  useEffect(() => {
    if (!scene) return;
    scene.traverse((body) => {
      if (!(
        body instanceof THREE.Mesh && body.geometry.hasAttribute("_finish")
      ))
        return;
      const colors = body.geometry.getAttribute("color");
      const finish = body.geometry.getAttribute("_finish");
      const tint = new THREE.Color(paint || body.userData.paint);
      for (let i = 0; i < colors.count; i++) {
        const m = finish.getX(i);
        if (m === 0) colors.setXYZ(i, tint.r, tint.g, tint.b);
        if (m === 10)
          colors.setXYZ(
            i,
            lights ? 1 : 0.08,
            lights ? 1 : 0.1,
            lights ? 0.85 : 0.12,
          );
        if (m === 8 || m === 9)
          colors.setXYZ(i, lights ? 1 : 0.16, 0.005, 0.005);
      }
      colors.needsUpdate = true;
    });
    invalidate();
  }, [scene, paint, lights, invalidate]);
  return scene ? <primitive object={scene} /> : null;
}

function ShowroomLight() {
  const renderer = useThree((s) => s.gl) as unknown as THREE.WebGPURenderer;
  const hdr = useEnvironment({ files: SHOWROOM_ENVIRONMENT });
  const env = use(prepareEnvironment(renderer, hdr));
  return <Environment map={env.texture} environmentIntensity={0.68} />;
}

function ExteriorFov() {
  const camera = useThree((s) => s.camera);
  const aspect = useThree((s) => s.size.width / s.size.height);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    camera.fov = THREE.MathUtils.radToDeg(
      2 * Math.atan(Math.tan(Math.PI / 9) * Math.max(1, 1.08 / aspect)),
    );
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, aspect, invalidate]);
  return null;
}

function Seat() {
  const camera = useThree((s) => s.camera);
  const aspect = useThree((s) => s.size.width / s.size.height);
  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const original = camera.clone();
    camera.near = 0.038;
    camera.position.set(-0.336, 1.105, 0.219);
    camera.rotation.set(-0.34, -0.055, 0, "YXZ");
    camera.fov = Math.min(77, 69 * Math.max(1, 1.327 / aspect));
    camera.updateProjectionMatrix();
    return () => {
      camera.position.copy(original.position);
      camera.quaternion.copy(original.quaternion);
      camera.fov = original.fov;
      camera.near = original.near;
      camera.updateProjectionMatrix();
    };
  }, [camera, aspect]);
  return null;
}

export default function VehicleLab() {
  const params = new URLSearchParams(location.search);
  const trial = params.get("strada") === "1";
  const [preview, setPreview] = useState(params.get("finish") === "1");
  const groups: ReadonlyArray<
    readonly [string, ReadonlyArray<readonly string[]>]
  > = trial
    ? [
        [
          "Strada · thử nghiệm",
          [...candidates, ["sedan-four", "Sedan EV · 4 cửa"]],
        ],
        ["Avoria · hiện tại", current.map((k) => [k, k])],
        ...GROUPS,
      ]
    : GROUPS;
  const [id, setId] = useState(
    () =>
      groups
        .flatMap(([, items]) => items)
        .find(([k]) => k === params.get("id"))?.[0] ??
      (trial ? "falco" : "xm1_co_ban_xe_dap"),
  );
  const [info, setInfo] = useState("");
  const [angle, setAngle] = useState(0);
  const [paint, setPaint] = useState("");
  const [original, setOriginal] = useState("#c64019");
  const [lights, setLights] = useState(true);
  const [available, setAvailable] = useState<Door[]>([]);
  const [open, setOpen] = useState<Partial<Record<Door, boolean>>>({});
  const [degrees, setDegrees] = useState(68);
  const fourDoors = trial && id === "sedan-four";
  const cabin = id === "falco-cabin";
  const strada = candidates.some(([k]) => k === id);
  const url = fourDoors
    ? "/models/vehicles/lab/sedan-four.glb"
    : strada
      ? `/models/vehicles/lab/imported/${id}.glb`
      : current.includes(id)
        ? `/models/vehicles/${id}.glb${Object.hasOwn(finishSamples, id) ? "?v=materials-1" : ""}`
        : `/models/vehicles/lab/${id}.glb`;
  // ?cam=x,y,z để chụp kiểm cùng một góc (vd. nhìn ngang từ +X kiểm đầu xe hướng +Z)
  // ?shot=1: chỉ còn xe trên nền trơn để render ảnh thẻ xe cho cửa hàng
  const [shot] = useState(() =>
    new URLSearchParams(location.search).has("shot"),
  );
  const [cam] = useState(
    () =>
      (new URLSearchParams(location.search)
        .get("cam")
        ?.split(",")
        .map(Number) ?? [4, 2.5, 5]) as [number, number, number],
  );
  const [driving, setDriving] = useState(params.get("drive") === "1");
  const sample = trial && Object.hasOwn(finishSamples, id);
  function selectVehicle(key: string) {
    setAngle(0);
    if (key !== id) setAvailable([]);
    setOpen({});
    setPaint("");
    setLights(true);
    setId(key);
  }
  if (driving)
    return (
      <DriveBoundary exit={() => setDriving(false)}>
        <TestDrive
          initial={params.get("id") ?? id}
          exit={() => setDriving(false)}
        />
      </DriveBoundary>
    );
  return (
    <div className={styles.lab}>
      <div className={styles.menu}>
        {trial && !shot && (
          <div className={styles.samples}>
            <b>Thử vật liệu</b>
            <label>
              <input
                type="checkbox"
                disabled={!sample}
                checked={sample && preview}
                onChange={(e) => setPreview(e.target.checked)}
              />{" "}
              Sơn và kính mới
            </label>
            {Object.entries(finishSamples).map(([key, label]) => (
              <button
                key={key}
                aria-pressed={key === id}
                onClick={() => selectVehicle(key)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {trial && !shot && (
          <button className={styles.drive} onClick={() => setDriving(true)}>
            Lái thử ô tô
          </button>
        )}
        {groups.map(([title, items]) => (
          <div key={title}>
            <b>{title}</b>
            {items
              .filter(
                ([k]) => !trial || shot || !Object.hasOwn(finishSamples, k!),
              )
              .map(([k, label]) => (
                <button
                  key={k}
                  aria-pressed={id === k}
                  onClick={() => selectVehicle(k!)}
                  style={{
                    display: "block",
                    width: "100%",
                    margin: "4px 0",
                    padding: 6,
                    textAlign: "left",
                    background: k === id ? "#c9a46a" : "#fff8e8",
                    border: "1px solid #8a6a3a",
                    borderRadius: 6,
                  }}
                >
                  {label}
                </button>
              ))}
          </div>
        ))}
      </div>
      <div className={styles.stage}>
        <div
          id="info"
          role="status"
          style={{
            position: "absolute",
            zIndex: 1,
            padding: 8,
            background: "#fff8",
            fontSize: 14,
          }}
        >
          <b>{id}</b> — {info}
        </div>
        {!shot && trial && !cabin && (strada || available.length > 0) && (
          <div className={styles.steering}>
            {strada && (
              <>
                <label>
                  Sơn{" "}
                  <input
                    aria-label="Màu sơn"
                    type="color"
                    value={paint || original}
                    onChange={(e) => setPaint(e.target.value)}
                  />
                </label>
                <button onClick={() => setPaint("")}>Màu gốc</button>
                <button
                  aria-pressed={lights}
                  onClick={() => setLights(!lights)}
                >
                  {lights ? "Tắt đèn" : "Bật đèn"}
                </button>
              </>
            )}
            {fourDoors && (
              <label>
                Góc mở{" "}
                <select
                  value={degrees}
                  onChange={(e) => setDegrees(Number(e.target.value))}
                >
                  {[30, 60, 68].map((v) => (
                    <option value={v} key={v}>
                      {v}°
                    </option>
                  ))}
                </select>
              </label>
            )}
            {available.map((key) => (
              <button
                key={key}
                aria-pressed={!!open[key]}
                onClick={() =>
                  setOpen((prev) => ({ ...prev, [key]: !prev[key] }))
                }
              >
                {open[key] ? "Đóng" : "Mở"} {doors[key]}
              </button>
            ))}
          </div>
        )}
        {cabin && (
          <div className={styles.steering}>
            Vô-lăng
            <input
              aria-label="Góc vô-lăng"
              type="range"
              min="-4.43"
              max="4.43"
              step="0.01"
              value={angle}
              onChange={(e) => setAngle(Number(e.target.value))}
            />
            <button onClick={() => setAngle(0)}>Trả thẳng</button>
          </div>
        )}
        <Canvas
          frameloop="demand"
          camera={{ position: cam, fov: 40 }}
          gl={async (props) => {
            const r = new THREE.WebGPURenderer({
              ...(props as object),
              antialias: true,
            });
            await r.init();
            return r;
          }}
        >
          <color attach="background" args={[shot ? "#f4efe4" : "#e3efda"]} />
          <hemisphereLight args={["#ffffff", "#b6c8a8", 1.2]} />
          <directionalLight position={[3, 5, 4]} intensity={2.5} />
          {/* phản chiếu trời để sơn bóng/kính không đen đặc như lúc chỉ có đèn */}
          <ShowroomLight />
          {!cabin && !shot && <gridHelper args={[20, 20]} />}
          {!trial && !shot && (
            <mesh position={[-1.5, 0.85, 0]}>
              <boxGeometry args={[0.4, 1.7, 0.25]} />
              <meshStandardMaterial color="#888" />
            </mesh>
          )}
          <Model
            id={id}
            preview={sample && preview ? id : undefined}
            key={url}
            url={url}
            angle={angle}
            paint={paint}
            lights={lights}
            open={open}
            doorAngle={fourDoors ? THREE.MathUtils.degToRad(degrees) : 1}
            onDoors={setAvailable}
            onInfo={setInfo}
            onOriginal={setOriginal}
          />
          {!cabin && !shot && <ExteriorFov />}
          {cabin ? (
            <Seat />
          ) : (
            <OrbitControls target={[0, shot ? 0.45 : 0.6, 0]} makeDefault />
          )}
        </Canvas>
      </div>
    </div>
  );
}

class DriveBoundary extends Component<{
  children: ReactNode;
  exit: () => void;
}> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div role="alert">
        Không thể mở sân thử. Kiểm tra các GLB trong
        models/vehicles/lab/imported.{" "}
        <button onClick={this.props.exit}>Về phòng xe</button>
      </div>
    ) : (
      this.props.children
    );
  }
}

function TestDrive({ initial, exit }: { initial: string; exit: () => void }) {
  const controls = useDriveControls(initial);
  const night = new URLSearchParams(location.search).get("night") === "1";
  return (
    <div className={styles.test}>
      <Canvas
        dpr={[1, 1.5]}
        camera={{ position: [48, 2, 7], near: 0.038, far: 230 }}
        gl={async (props) => {
          const renderer = new THREE.WebGPURenderer({
            ...(props as object),
            antialias: true,
          });
          await renderer.init();
          return renderer;
        }}
      >
        <color attach="background" args={[night ? "#101831" : "#c5e4ed"]} />
        <hemisphereLight args={["#fff9eb", "#c2c5ad", night ? 0.16 : 1.65]} />
        <directionalLight
          position={[5, 8, -4]}
          intensity={night ? 0.12 : 2.3}
        />
        <Suspense fallback={null}>
          {!night && <ShowroomLight />}
          <FalcoDrive controls={controls} />
        </Suspense>
      </Canvas>
      <DrivePanel controls={controls} exit={exit} />
    </div>
  );
}
