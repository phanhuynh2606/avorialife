import { SHOWROOM_ENVIRONMENT } from "@avoria/game-client/environment";
import {
  VehicleMesh,
  vehicleDriverDoor,
  vehicleWindshield,
} from "@avoria/game-client/vehicles";
import type { VehicleCode } from "@avoria/game-config";
import {
  Environment,
  OrbitControls,
  PerspectiveCamera,
  useEnvironment,
} from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import {
  Suspense,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import { WebGPURenderer } from "three/webgpu";
import styles from "./VehiclePreview.module.css";

interface VehicleSceneProps {
  kind: VehicleCode;
}

interface ModelProps extends VehicleSceneProps {
  open: boolean;
  seated: boolean;
  onReady: (ready: boolean) => void;
}

function Model({ kind, open, seated, onReady }: ModelProps) {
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
        showroom
        kind={kind}
        doorRef={door}
        driverViewRef={view}
        onReadyChange={onReady}
      />
    </>
  );
}

export default function VehicleScene({ kind }: VehicleSceneProps) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [seated, setSeated] = useState(false);
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const eye = vehicleWindshield(kind);
  const distance = eye ? 6.4 : 3.3;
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
            position: [distance * 0.8, distance * 0.35 + 0.65, distance * 0.6],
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
          <hemisphereLight args={["#ffffff", "#e8c497", 1.4]} />
          <directionalLight position={[3, 5, 4]} intensity={2.5} />
          <Suspense fallback={null}>
            <Model kind={kind} open={open} seated={seated} onReady={setReady} />
          </Suspense>
          {seated && eye ? (
            <PerspectiveCamera
              makeDefault
              position={eye}
              rotation={[-0.225, Math.PI, 0, "YXZ"]}
              fov={76}
              near={0.038}
            />
          ) : (
            <OrbitControls
              ref={controls}
              target={[0, 0.65, 0]}
              enablePan={false}
              minDistance={distance * 0.45}
              maxDistance={distance * 1.6}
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
                onClick={() => setSeated(!seated)}
              >
                {seated ? "Xem bên ngoài" : "Xem ghế lái"}
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}
