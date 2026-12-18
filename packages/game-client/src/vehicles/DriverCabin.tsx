import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import type { VehicleCode } from "@avoria/game-config";
import { useAmbientVehicleModels } from "../hooks/use-ambient-vehicle-models";
import { useDispose } from "../hooks/use-dispose";
import { usePrecompiled } from "../hooks/use-precompiled";

// Tải và biên dịch cabin ẩn sau khi lên xe: lần bấm V đầu không còn khựng ~100 ms (STR-20).
const CABIN_PRELOAD_DELAY_MS = 1500;

import { setCabinRainGain } from "../audio/background";
import { WindshieldRain } from "./WindshieldRain";
import { CabinInterior } from "./CorsaInterior";
import type { DriverWheel } from "./DriverArms";

export interface CabinStyle {
  family: "corsa" | "falco" | "strale" | "classic";
  scale: [number, number, number];
  leather: string;
  trim: string;
  stitch: string;
}

interface DriverCabinProps {
  rain: boolean;
  drops: boolean;
  night: number;
  view: RefObject<boolean>;
  speed: RefObject<number>;
  steer?: RefObject<number>;
  position: [number, number, number];
  cabin: CabinStyle;
  body: THREE.Group;
  hood?: THREE.Object3D;
  wheel: DriverWheel;
  kind: VehicleCode;
  paint?: string;
}

export function DriverCabin(props: DriverCabinProps) {
  const [loaded, setLoaded] = useState(false);
  const group = useRef<THREE.Group>(null);
  const { body } = props;
  useEffect(() => {
    const timer = setTimeout(() => setLoaded(true), CABIN_PRELOAD_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  useLayoutEffect(
    () => () => {
      setCabinRainGain(false);
      body.visible = true;
    },
    [body],
  );
  useFrame(() => {
    setCabinRainGain(props.view.current, props.cabin.family === "classic");
    body.visible = !props.view.current;
    if (!loaded && props.view.current) setLoaded(true);
    if (group.current) group.current.visible = props.view.current;
  });
  if (!loaded) return null;
  return (
    <group ref={group} name="driver-view">
      {props.hood && (
        <group position={body.position}>
          <primitive object={props.hood} />
        </group>
      )}
      <FullInterior {...props} />
      <group
        position={props.wheel.center}
        rotation-y={Math.PI}
        scale={props.cabin.scale}
      >
        <WindshieldRain
          rain={props.rain}
          drops={props.drops}
          view={props.view}
          family={props.cabin.family}
        />
      </group>
    </group>
  );
}

export function bodyPaint(body: THREE.Group) {
  let paint: string | undefined;
  body.traverse((node) => {
    if (
      paint ||
      !(node instanceof THREE.Mesh) ||
      node.material.name !== "Body_Paint"
    )
      return;
    const color = node.material.color.clone();
    const colors = node.geometry.getAttribute("color");
    if (colors)
      color.multiply(new THREE.Color().fromBufferAttribute(colors, 0));
    paint = "#" + color.getHexString();
  });
  return paint;
}

function FullInterior(props: DriverCabinProps) {
  const { cabin, wheel, body } = props;
  const paint = useMemo(
    () => props.paint ?? bodyPaint(body),
    [props.paint, body],
  );
  const urls = useMemo(
    () => [`/models/vehicles/${cabin.family}-cabin.glb?v=hood-1`],
    [cabin.family],
  );
  const [model] = useAmbientVehicleModels(urls);
  const compiled = useRef<THREE.Group>(null);
  usePrecompiled(model ?? null, compiled);
  if (!model)
    return (
      <>
        <CabinFallback body={body} />
        {cabin.family !== "classic" && <Speedometer {...props} />}
      </>
    );
  const offset: [number, number, number] =
    cabin.family === "falco"
      ? [0, 0.052, 0.128]
      : cabin.family === "strale"
        ? [0, 0.034, 0.152]
        : [0, 0, 0.252];
  return (
    <group ref={compiled}>
      <CabinInterior {...props} model={model} paint={paint} />
      {cabin.family !== "classic" && (
        <group position={wheel.center} scale={cabin.scale}>
          <Speedometer {...props} position={offset} />
        </group>
      )}
    </group>
  );
}

// Khi GLB chậm hoặc lỗi, chỉ hiện nội thất nhẹ để kính ngoài không che đường.
function CabinFallback({ body }: Pick<DriverCabinProps, "body">) {
  const cabin = useMemo(
    () => body.getObjectByName("driver_cabin")?.clone(),
    [body],
  );
  // Bản sao dùng chung geometry và material với thân xe.
  useDispose(cabin, (root) => root?.traverse((node) => node.dispose()));
  return cabin ? (
    <group position={body.position}>
      <primitive object={cabin} />
    </group>
  ) : null;
}

const NIGHT_DISPLAY = new THREE.Color("#bcefff");

function Speedometer({ speed, view, position, night }: DriverCabinProps) {
  const display = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 384;
    canvas.height = 110;
    const map = new THREE.CanvasTexture(canvas);
    // Màn hình nhỏ trong cabin chỉ cần lấy mẫu trực tiếp khi số tốc độ đổi.
    map.generateMipmaps = false;
    map.minFilter = THREE.LinearFilter;
    map.colorSpace = THREE.SRGBColorSpace;
    return { map, ctx: canvas.getContext("2d")!, last: "" };
  }, []);
  useDispose(display.map, (map) => map.dispose());
  useFrame(() => {
    if (!view.current) return;
    const { ctx, map } = display;
    const label =
      (speed.current < -0.1 ? "R  " : "") +
      Math.round(Math.abs(speed.current) * 3.6);
    if (label === display.last) return;
    display.last = label;
    ctx.fillStyle = "#0b1929";
    ctx.fillRect(0, 0, 384, 110);
    ctx.fillStyle = "#ff9159";
    ctx.fillRect(8, 4, 368, 5);
    ctx.textAlign = "center";
    ctx.font = "bold 76px monospace";
    ctx.fillStyle = "white";
    ctx.fillText(label, 166, 87);
    ctx.font = "bold 26px sans-serif";
    ctx.fillStyle = "#9be5e2";
    ctx.fillText("km/h", 302, 78);
    map.needsUpdate = true;
  });
  return (
    <mesh name="speedometer" position={position} rotation={[0.24, Math.PI, 0]}>
      <planeGeometry args={[0.195, 0.056]} />
      <meshBasicMaterial
        color={new THREE.Color().lerp(NIGHT_DISPLAY, night)}
        map={display.map}
        toneMapped={false}
      />
    </mesh>
  );
}
