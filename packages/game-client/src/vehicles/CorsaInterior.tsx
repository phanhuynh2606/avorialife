import { useFrame } from "@react-three/fiber";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type RefObject,
} from "react";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import * as THREE from "three/webgpu";
import { useDispose } from "../hooks/use-dispose";
import type { DriverWheel } from "./DriverArms";

interface CorsaParts {
  rim: THREE.Object3D;
  interior: THREE.Object3D;
}
let shared: Promise<CorsaParts> | undefined;

// Giữ một GLB cho cả phiên, chỉ clone node để xoay vô-lăng riêng.
export function useCorsaCabin(active: boolean) {
  const [model, setModel] = useState<CorsaParts>();
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    shared ??= new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .loadAsync("/models/vehicles/corsa-cabin.glb")
      .then(({ scene }) => {
        const rim = scene.getObjectByName("steering_wheel");
        const interior = scene.getObjectByName("interior");
        if (!rim || !interior) throw new Error("Invalid Corsa GLB");
        return { rim, interior };
      });
    void shared.then(
      ({ rim, interior }) => {
        if (!cancelled)
          setModel({ rim: rim.clone(), interior: interior.clone() });
      },
      (error) => {
        shared = undefined;
        console.warn("Corsa cabin fallback", error);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [active]);
  return model;
}

interface CorsaInteriorProps {
  model: CorsaParts;
  body: THREE.Group;
  view: RefObject<boolean>;
  steer?: RefObject<number>;
  wheel: DriverWheel;
  scale: [number, number, number];
  walnut?: boolean;
}

export function CorsaInterior({
  model,
  body,
  view,
  steer,
  wheel,
  scale,
  walnut,
}: CorsaInteriorProps) {
  const { rim, interior } = model;
  useLayoutEffect(() => {
    if (!walnut) return;
    const mesh = interior.children[0];
    if (
      !(mesh instanceof THREE.Mesh) ||
      !(mesh.material instanceof THREE.MeshStandardMaterial)
    )
      return;
    const original = mesh.material;
    const material = original.clone();
    material.color.setRGB(1.65, 0.83, 0.52);
    mesh.material = material;
    return () => {
      mesh.material = original;
      material.dispose();
    };
  }, [interior, walnut]);
  const old = useMemo(() => body.getObjectByName("driver_cabin"), [body]);
  useLayoutEffect(
    () => () => {
      if (old) old.visible = true;
    },
    [old],
  );
  useFrame(() => {
    if (old) old.visible = !view.current;
    rim.rotation.z = (steer?.current ?? 0) * 0.82;
  });
  return (
    <group position={wheel.center} rotation-y={Math.PI}>
      <group scale={scale}>
        <primitive object={interior} />
        <Radio />
      </group>
      <group rotation-x={-wheel.tilt} scale={wheel.radius / 0.171}>
        <primitive object={rim} />
      </group>
    </group>
  );
}

// Mặt kính RADIO theo stack trong cockpit.py. GLB không mang shader màn hình Strada.
function Radio() {
  const map = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 384;
    canvas.height = 192;
    const ctx = canvas.getContext("2d")!;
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
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, []);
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
