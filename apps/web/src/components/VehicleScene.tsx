import { SHOWROOM_ENVIRONMENT } from "@avoria/game-client/environment";
import {
  VehicleMesh,
  vehicleDriverDoor,
  vehicleDriverWheel,
  vehicleWindshield,
} from "@avoria/game-client/vehicles";
import type { VehicleCode } from "@avoria/game-config";
import {
  Environment,
  OrbitControls,
  PerspectiveCamera,
  useEnvironment,
} from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import {
  Suspense,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import { WebGPURenderer } from "three/webgpu";
import { framePhoto } from "../lib/frame-photo";
import styles from "./VehiclePreview.module.css";

const EXTERIOR = [
  { label: "Ba phần tư", x: 0.8, y: 0.35, z: 0.6 },
  { label: "Đầu xe", x: 0, y: 0.19, z: 0.96 },
  { label: "Đuôi xe", x: 0, y: 0.19, z: -0.96 },
] as const;
type Shot = (typeof EXTERIOR)[number] | "driver" | "wheel";

interface VehicleSceneProps {
  upgrades?: import("@avoria/game-config").VehicleUpgradeLevels;
  customization: import("@avoria/game-config").VehiclePaint;
  kind: VehicleCode;
}

interface ModelProps extends VehicleSceneProps {
  open: boolean;
  seated: boolean;
  onReady: (ready: boolean) => void;
}

function Model({
  customization,
  upgrades,
  kind,
  open,
  seated,
  onReady,
}: ModelProps) {
  const environment = useEnvironment({ files: SHOWROOM_ENVIRONMENT });
  const door = useRef(0);
  const view = useRef(false);
  useLayoutEffect(() => {
    door.current = open ? -1.1 : 0;
    view.current = seated;
  }, [open, seated]);
  return (
    <>
      <Environment map={environment} environmentIntensity={0.68} />
      <VehicleMesh
        customization={customization}
        upgrades={upgrades}
        showroom
        kind={kind}
        doorRef={door}
        driverViewRef={view}
        onReadyChange={onReady}
      />
    </>
  );
}

function PhotoCapture({ capture }: { capture: (blob: Blob | null) => void }) {
  // Copy before the browser presents and clears the canvas.
  const pending = useRef(true);
  useFrame(({ gl, scene, camera }) => {
    gl.render(scene, camera);
    if (!pending.current) return;
    pending.current = false;
    try {
      gl.domElement.toBlob(capture, "image/png");
    } catch {
      capture(null);
    }
  }, 1);
  return null;
}

export default function VehicleScene({
  kind,
  customization,
  upgrades,
}: VehicleSceneProps) {
  const [ready, setReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState("");
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [shot, setShot] = useState<Shot>(EXTERIOR[0]);
  const seated = typeof shot === "string";
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const eye = vehicleWindshield(kind);
  const wheel = shot === "wheel" && vehicleDriverWheel(kind);
  const distance = eye ? 6.4 : 3.3;
  const positionCamera = useCallback(
    (orbit: ComponentRef<typeof OrbitControls> | null) => {
      controls.current = orbit;
      if (!orbit || typeof shot === "string") return;
      orbit.object.position.set(
        distance * shot.x,
        0.65 + distance * shot.y,
        distance * shot.z,
      );
      orbit.update();
    },
    [shot, distance],
  );
  if (failed) return <p role="status">Không thể hiển thị xe 3D.</p>;
  return (
    <>
      <div
        className={styles.stage}
        style={{ opacity: ready ? 1 : 0 }}
        tabIndex={ready && !seated ? 0 : -1}
        aria-label="Dùng phím trái, phải để xoay và cộng, trừ để thu phóng"
        onKeyDown={(event) => {
          const orbit = controls.current;
          if (!orbit) return;
          switch (event.key) {
            case "ArrowLeft":
              orbit.setAzimuthalAngle(orbit.getAzimuthalAngle() - Math.PI / 6);
              break;
            case "ArrowRight":
              orbit.setAzimuthalAngle(orbit.getAzimuthalAngle() + Math.PI / 6);
              break;
            case "+":
            case "=":
              orbit.dollyIn(0.85);
              break;
            case "-":
              orbit.dollyOut(0.85);
              break;
            default:
              return;
          }
          event.preventDefault();
          orbit.update();
        }}
      >
        <Canvas
          dpr={[1, 1.5]}
          camera={{
            position: [0, 1, distance],
            fov: 38,
            near: 0.038,
          }}
          gl={async (props) => {
            if (!(props.canvas instanceof HTMLCanvasElement))
              throw new Error("Thiếu khung xem xe");
            const renderer = new WebGPURenderer({
              canvas: props.canvas,
              alpha: true,
              antialias: true,
            });
            renderer.onDeviceLost = () => setFailed(true);
            await renderer.init();
            return renderer;
          }}
        >
          {capturing && (
            <PhotoCapture
              capture={async (blob) => {
                setCapturing(false);
                try {
                  await framePhoto(blob);
                } catch {
                  setError("Không lưu được ảnh. Hãy thử lại.");
                }
              }}
            />
          )}
          <group scale={eye ? 3 : 1.55}>
            <mesh position={[0, -0.055, 0]}>
              <cylinderGeometry args={[1, 1, 0.1, 96]} />
              <meshStandardMaterial
                color="#a47750"
                metalness={0.55}
                roughness={0.32}
              />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.003, 0]}>
              <torusGeometry args={[0.975, 0.012, 8, 96]} />
              <meshBasicMaterial color="#ffdf84" toneMapped={false} />
            </mesh>
          </group>
          <hemisphereLight args={["#ffffff", "#e8c497", 1.4]} />
          <directionalLight position={[3, 5, 4]} intensity={2.5} />
          <Suspense fallback={null}>
            <Model
              customization={customization}
              upgrades={upgrades}
              kind={kind}
              open={open}
              seated={seated}
              onReady={setReady}
            />
          </Suspense>
          {seated && eye ? (
            <PerspectiveCamera
              makeDefault
              position={eye}
              onUpdate={(camera) => {
                if (wheel) camera.lookAt(...wheel.center);
                else camera.rotation.set(-0.225, Math.PI, 0, "YXZ");
              }}
              fov={wheel ? 51 : 76}
              near={0.038}
            />
          ) : (
            <OrbitControls
              ref={positionCamera}
              target={[0, 0.65, 0]}
              enablePan={false}
              minDistance={distance * 0.45}
              maxDistance={distance * 1.6}
              minPolarAngle={0.15}
              maxPolarAngle={Math.PI / 2}
            />
          )}
        </Canvas>
      </div>
      {!ready ? (
        <p role="status">Đang tải xe…</p>
      ) : (
        <>
          {!seated && <p>Kéo để xoay · Cuộn hoặc chụm để thu phóng</p>}
          <div className={styles.actions}>
            <button
              type="button"
              className="gpn-btn sm"
              disabled={capturing}
              onClick={() => {
                setError("");
                setCapturing(true);
              }}
            >
              Chụp PNG
            </button>
            {error && <span role="alert">{error}</span>}
            {EXTERIOR.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className="gpn-btn alt sm"
                onClick={() => setShot({ ...preset })}
              >
                {preset.label}
              </button>
            ))}
          </div>
          {eye && (
            <div className={styles.actions}>
              {!seated && vehicleDriverDoor(kind) && (
                <button
                  type="button"
                  className="gpn-btn alt sm"
                  onClick={() => setOpen(!open)}
                >
                  {open ? "Đóng cửa" : "Mở cửa"}
                </button>
              )}
              <button
                type="button"
                className="gpn-btn sm"
                aria-pressed={shot === "driver"}
                onClick={() => setShot("driver")}
              >
                Xem ghế lái
              </button>
              {vehicleDriverWheel(kind) && (
                <button
                  type="button"
                  className="gpn-btn alt sm"
                  aria-pressed={shot === "wheel"}
                  onClick={() => setShot("wheel")}
                >
                  Vô-lăng
                </button>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}
