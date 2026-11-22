"use client";

import { Canvas, extend } from "@react-three/fiber";
import { Suspense } from "react";
import { PresetAvatar, type PresetColors } from "@avoria/game-client";
import * as THREE from "three/webgpu";

extend(THREE as never);

interface PreviewProps {
  /** Nhân vật Meshy chọn sẵn, màu đổi bằng mask. */
  preset: { id: string; colors: PresetColors; clip: string };
  /** Chrome không màn hình không vẽ kịp WebGPU khi chụp kiểm. */
  forceWebGL?: boolean;
  /** Lab: [x,y,z, nhìn x,y,z] để chụp cận (bàn tay…). */
  view?: number[];
  height?: number;
}

export default function Preview({ preset, forceWebGL, view, height = 300 }: PreviewProps) {
  return (
    <div style={{ height, borderRadius: 20, overflow: "hidden" }}>
      <Canvas
        camera={{ position: (view?.slice(0, 3) ?? [2.2, 1.7, 3]) as [number, number, number], fov: 35 }}
        gl={async (props) => {
          const renderer = new THREE.WebGPURenderer({
            ...(props as object),
            antialias: true,
            forceWebGL,
          });
          await renderer.init();
          return renderer;
        }}
        onCreated={({ camera }) => camera.lookAt(view?.[3] ?? 0, view?.[4] ?? 0.8, view?.[5] ?? 0)}
      >
        <color attach="background" args={["#e3efda"]} />
        <hemisphereLight args={["#ffffff", "#b6c8a8", 2]} />
        <directionalLight position={[3, 5, 4]} intensity={2} />
        <Suspense fallback={null}>
          <PresetAvatar key={preset.id} preset={preset.id} colors={preset.colors} clip={preset.clip} />
        </Suspense>
      </Canvas>
    </div>
  );
}
