"use client";

import { Canvas, extend, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Suspense, useEffect, useRef } from "react";
import { PresetAvatar } from "@avoria/game-client";
import type { Outfit } from "@avoria/contracts";
import * as THREE from "three/webgpu";

extend(THREE as never);

interface PreviewProps {
  preset: { clip: string; outfit?: Outfit; coat?: boolean; helmet?: boolean };
  /** Chrome không màn hình không vẽ kịp WebGPU khi chụp kiểm. */
  forceWebGL?: boolean;
  /** [x,y,z, nhìn x,y,z] để đặt hoặc chuyển mượt góc máy ảnh (đầu, cổ tay, giày…). */
  view?: number[];
  height?: number;
  /** Cho phép kéo chuột xoay 360° quanh nhân vật (dùng cho lab/gương thử đồ). */
  orbit?: boolean;
  /** Nền gương tối ấm kiểu phòng thử đồ gỗ thay cho nền xanh sáng của lab. */
  studio?: boolean;
}

type OrbitHandle = {
  target: THREE.Vector3;
  update: () => void;
};

function CameraRig({ view, orbit }: { view: readonly [number, number, number, number, number, number]; orbit: boolean }) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitHandle | null>(null);
  const desiredPos = useRef(new THREE.Vector3(view[0], view[1], view[2]));
  const desiredTarget = useRef(new THREE.Vector3(view[3], view[4], view[5]));
  const animating = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    desiredPos.current.set(view[0], view[1], view[2]);
    desiredTarget.current.set(view[3], view[4], view[5]);
    if (!mounted.current) {
      mounted.current = true;
      camera.position.copy(desiredPos.current);
      if (controlsRef.current) {
        controlsRef.current.target.copy(desiredTarget.current);
        controlsRef.current.update();
      } else {
        camera.lookAt(desiredTarget.current);
      }
      return;
    }
    animating.current = true;
  }, [camera, view[0], view[1], view[2], view[3], view[4], view[5]]);

  useFrame((_, delta) => {
    if (!animating.current) return;
    const alpha = 1 - Math.exp(-Math.min(delta, 0.1) * 9);
    camera.position.lerp(desiredPos.current, alpha);
    const controls = controlsRef.current;
    if (controls) {
      controls.target.lerp(desiredTarget.current, alpha);
      controls.update();
    } else {
      camera.lookAt(desiredTarget.current);
    }
    const posDone = camera.position.distanceToSquared(desiredPos.current) < 0.0002;
    const targetDone = !controls || controls.target.distanceToSquared(desiredTarget.current) < 0.0002;
    if (posDone && targetDone) {
      camera.position.copy(desiredPos.current);
      if (controls) {
        controls.target.copy(desiredTarget.current);
        controls.update();
      } else {
        camera.lookAt(desiredTarget.current);
      }
      animating.current = false;
    }
  });

  if (!orbit) return null;
  return (
    <OrbitControls
      ref={controlsRef as never}
      target={[view[3], view[4], view[5]]}
      enablePan={false}
      minDistance={0.42}
      maxDistance={5.5}
      minPolarAngle={0.25}
      maxPolarAngle={Math.PI - 0.18}
      onStart={() => {
        animating.current = false;
      }}
    />
  );
}

export default function Preview({ preset, forceWebGL, view, height = 300, orbit = false, studio = false }: PreviewProps) {
  const resolvedView: readonly [number, number, number, number, number, number] = [
    view?.[0] ?? 2.2,
    view?.[1] ?? 1.7,
    view?.[2] ?? 3,
    view?.[3] ?? 0,
    view?.[4] ?? 0.8,
    view?.[5] ?? 0,
  ];
  return (
    <div style={{ height, borderRadius: 20, overflow: "hidden" }}>
      <Canvas
        camera={{ position: [resolvedView[0], resolvedView[1], resolvedView[2]], fov: 35, near: 0.05, far: 40 }}
        gl={async (props) => {
          const renderer = new THREE.WebGPURenderer({
            ...(props as object),
            antialias: true,
            forceWebGL,
          });
          await renderer.init();
          return renderer;
        }}
        onCreated={({ camera }) => camera.lookAt(resolvedView[3], resolvedView[4], resolvedView[5])}
      >
        <color attach="background" args={[studio ? "#251c12" : "#e3efda"]} />
        {studio ? (
          <>
            <hemisphereLight args={["#fff4e0", "#4a3723", 1.75]} />
            <directionalLight position={[2.6, 4.5, 3.6]} intensity={2.1} color="#fff7eb" />
            <directionalLight position={[-2.8, 2.4, -2.4]} intensity={0.95} color="#ffdba8" />
            <mesh position={[0, -0.025, 0]} receiveShadow>
              <cylinderGeometry args={[0.72, 0.78, 0.05, 36]} />
              <meshStandardMaterial color="#4e3820" roughness={0.68} metalness={0.08} />
            </mesh>
            <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[0.66, 0.71, 36]} />
              <meshBasicMaterial color="#c9a050" />
            </mesh>
          </>
        ) : (
          <>
            <hemisphereLight args={["#ffffff", "#b6c8a8", 2]} />
            <directionalLight position={[3, 5, 4]} intensity={2} />
          </>
        )}
        <Suspense fallback={null}>
          <PresetAvatar clip={preset.clip} outfit={preset.outfit} raincoat={preset.coat ? "walk" : undefined} shipperOnDuty={preset.helmet} />
        </Suspense>
        <CameraRig view={resolvedView} orbit={orbit} />
      </Canvas>
    </div>
  );
}
