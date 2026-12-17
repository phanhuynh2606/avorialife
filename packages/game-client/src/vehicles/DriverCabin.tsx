import {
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

import { CorsaInterior, useCorsaCabin } from "./CorsaInterior";
import type { DriverWheel } from "./DriverArms";

interface DriverCabinProps {
  view: RefObject<boolean>;
  speed: RefObject<number>;
  steer?: RefObject<number>;
  position: [number, number, number];
  cabin?: string[];
  body: THREE.Group;
  wheel?: DriverWheel;
  kind: VehicleCode;
  paint?: string;
  corsaScale?: [number, number, number];
}

export function DriverCabin(props: DriverCabinProps) {
  const [loaded, setLoaded] = useState(false);
  const group = useRef<THREE.Group>(null);
  const { body, wheel, corsaScale } = props;
  useLayoutEffect(
    () => () => {
      body.visible = true;
    },
    [body],
  );
  useFrame(() => {
    body.visible = !props.view.current;
    if (!loaded && props.view.current) setLoaded(true);
    if (group.current) group.current.visible = props.view.current;
  });
  const corsa = useCorsaCabin(loaded && !!corsaScale);
  if (!loaded) return null;
  return (
    <group ref={group} name="driver-view">
      {props.cabin ? (
        <FullInterior {...props} urls={props.cabin} />
      ) : (
        !corsa && <CabinFallback body={body} />
      )}
      {corsa && corsaScale && wheel ? (
        <>
          <CorsaInterior
            {...props}
            walnut={props.kind === "classic"}
            model={corsa}
            scale={corsaScale}
            wheel={wheel}
          />
          {/* Dịch ra trước mặt số 25 mm để tránh kim và vành đồng hồ. */}
          <group position={wheel.center} scale={corsaScale}>
            <Speedometer {...props} position={[0, 0, 0.252]} />
          </group>
        </>
      ) : (
        <Speedometer {...props} />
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
  return cabin ? (
    <group position={body.position}>
      <primitive object={cabin} />
    </group>
  ) : null;
}

function FullInterior({
  body,
  steer,
  urls,
}: DriverCabinProps & { urls: string[] }) {
  const [model] = useAmbientVehicleModels(urls);
  const wheel = model?.getObjectByName("steering_wheel");
  useFrame(() => {
    if (wheel) wheel.rotation.z = (steer?.current ?? 0) * 0.82;
  });
  // Lab nhìn về -Z, đầu xe trong game hướng +Z.
  return model ? (
    <primitive object={model} rotation-y={Math.PI} />
  ) : (
    <CabinFallback body={body} />
  );
}

function Speedometer({ speed, view, position }: DriverCabinProps) {
  const display = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 384;
    canvas.height = 110;
    const map = new THREE.CanvasTexture(canvas);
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
      <meshBasicMaterial map={display.map} toneMapped={false} />
    </mesh>
  );
}
