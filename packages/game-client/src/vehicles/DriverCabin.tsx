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

import { DriverWindows } from "./DriverWindows";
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
  band?: [number, number];
  cowl?: [number, number];
  corsaScale?: [number, number, number];
}

export function DriverCabin(props: DriverCabinProps) {
  const [loaded, setLoaded] = useState(false);
  const group = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!loaded && props.view.current) setLoaded(true);
    if (group.current) group.current.visible = props.view.current;
  });
  const { wheel, corsaScale } = props;
  const corsa = useCorsaCabin(loaded && !!corsaScale);
  if (!loaded) return null;
  return (
    <group ref={group} name="driver-view">
      {props.band && (
        <DriverWindows {...props} band={props.band} detailed={!!corsa} />
      )}
      {props.cabin && <FullInterior {...props} urls={props.cabin} />}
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

function FullInterior({
  body,
  steer,
  view,
  urls,
}: DriverCabinProps & { urls: string[] }) {
  const [model] = useAmbientVehicleModels(urls);
  const wheel = model?.getObjectByName("steering_wheel");
  // Cabin chi tiết đã có mũi xe và gương.
  useLayoutEffect(
    () => () => {
      body.visible = true;
    },
    [body],
  );
  useFrame(() => {
    body.visible = !model || !view.current;
    if (wheel) wheel.rotation.z = (steer?.current ?? 0) * 0.82;
  });
  // Lab nhìn về -Z, đầu xe trong game hướng +Z.
  return model ? <primitive object={model} rotation-y={Math.PI} /> : null;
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
