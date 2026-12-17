import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, type RefObject } from "react";
import * as THREE from "three/webgpu";
import type { VehicleCode } from "@avoria/game-config";
import { useDispose } from "../hooks/use-dispose";
import type { DriverWheel } from "./DriverArms";
import type { CabinStyle } from "./DriverCabin";

interface CabinInteriorProps {
  model: THREE.Group;
  hood?: THREE.Object3D;
  steer?: RefObject<number>;
  wheel: DriverWheel;
  cabin: CabinStyle;
  paint?: string;
  kind: VehicleCode;
}

function useTint(
  nodes: THREE.Object3D[],
  region: string,
  color: string,
  roughness = 0.68,
) {
  useLayoutEffect(() => {
    const mesh = nodes.find((node) => node.name === region)?.children[0];
    if (
      !(mesh instanceof THREE.Mesh) ||
      !(mesh.material instanceof THREE.MeshStandardMaterial)
    )
      return;
    const original = mesh.material;
    const material = original.clone();
    material.color.set(color);
    material.roughness = roughness;
    mesh.material = material;
    return () => {
      mesh.material = original;
      material.dispose();
    };
  }, [nodes, region, color, roughness]);
}

export function CabinInterior({
  model,
  hood,
  steer,
  wheel,
  cabin,
  paint = "#526372",
  kind,
}: CabinInteriorProps) {
  const { rim, interior } = useMemo(() => {
    const rim = model.getObjectByName("steering_wheel")!;
    return {
      rim: rim.clone(),
      interior: model.children
        .filter(
          (node) => node !== rim && !(hood && node.name.startsWith("exterior")),
        )
        .map((node) => node.clone()),
    };
  }, [model, hood]);
  const radius =
    cabin.family === "falco"
      ? 0.168
      : cabin.family === "strale"
        ? 0.178
        : 0.171;
  useTint(
    interior,
    "leather",
    cabin.leather,
    kind === "supercar" || kind === "jeep" ? 0.96 : 0.68,
  );
  useTint(
    interior,
    "trim",
    cabin.trim,
    kind === "sedan_ev" ? 0.16 : kind === "jeep" ? 0.95 : 0.42,
  );
  useTint(interior, "stitch", cabin.stitch);
  useTint(interior, "paint", paint);
  useTint(interior, "exterior_paint", paint);
  useFrame(() => {
    rim.rotation.z = (steer?.current ?? 0) * 0.82;
  });
  return (
    <group position={wheel.center} rotation-y={Math.PI}>
      <group scale={cabin.scale}>
        {interior.map((node) => (
          <primitive key={node.uuid} object={node} />
        ))}
        {cabin.family === "corsa" && <CenterPanel vent={kind === "jeep"} />}
      </group>
      <group rotation-x={-wheel.tilt} scale={wheel.radius / radius}>
        <primitive object={rim} />
      </group>
    </group>
  );
}

// Mặt kính RADIO theo stack trong cockpit.py. GLB không mang shader màn hình Strada.
interface CenterPanelProps {
  vent: boolean;
}

function CenterPanel({ vent }: CenterPanelProps) {
  const map = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 384;
    canvas.height = 192;
    const ctx = canvas.getContext("2d")!;
    if (vent) {
      ctx.fillStyle = "#15191a";
      ctx.fillRect(0, 0, 384, 192);
      for (let y = 12; y < 192; y += 24) {
        ctx.fillStyle = "#555958";
        ctx.fillRect(0, y, 384, 10);
        ctx.fillStyle = "#8a8e89";
        ctx.fillRect(0, y, 384, 2);
      }
      ctx.fillStyle = "#363936";
      ctx.fillRect(184, 0, 16, 192);
    } else {
      ctx.fillStyle = "#102638";
      ctx.fillRect(0, 0, 384, 192);
      ctx.fillStyle = "#86ebe4";
      ctx.font = "bold 19px sans-serif";
      ctx.fillText("AVORIA   /   FM", 24, 36);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 50px monospace";
      ctx.fillText("98.6", 24, 103);
      for (let i = 0; i < 33; i++) {
        ctx.fillStyle = i === 15 ? "#ff9159" : "#75bfc9";
        ctx.fillRect(24 + i * 10, 165, 4, i === 15 ? -40 : i % 4 ? -9 : -20);
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, [vent]);
  useDispose(map, (texture) => texture.dispose());
  return (
    <mesh
      position={[0.47, -0.063, -0.194]}
      rotation={[-0.275, -0.246, 0, "YXZ"]}
    >
      <planeGeometry args={[0.242, 0.12]} />
      <meshBasicMaterial map={map} toneMapped={false} />
    </mesh>
  );
}
