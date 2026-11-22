"use client";

import { Canvas, extend } from "@react-three/fiber";
import { Suspense } from "react";
import { Character, PresetAvatar, type Appearance, type Outfit, type PresetColors } from "@avoria/game-client";
import * as THREE from "three/webgpu";

extend(THREE as never);

interface PreviewProps {
  appearance: Appearance;
  outfit: Outfit;
  /** Có thì xem thử nhân vật mẫu Meshy đổi màu bằng mask thay cho nhân vật cũ. */
  preset?: { id: string; colors: PresetColors; clip: string };
  /** Chrome không màn hình không vẽ kịp WebGPU khi chụp kiểm. */
  forceWebGL?: boolean;
  /** Lab: [x,y,z, nhìn x,y,z] để chụp cận (bàn tay…). */
  view?: number[];
  height?: number;
}

export default function Preview({ appearance, outfit, preset, forceWebGL, view, height = 300 }: PreviewProps) {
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
        {preset ? (
          <Suspense fallback={null}>
            <PresetAvatar key={preset.id} preset={preset.id} colors={preset.colors} clip={preset.clip} />
          </Suspense>
        ) : (
          <Character appearance={appearance} outfit={outfit} />
        )}
      </Canvas>
    </div>
  );
}
