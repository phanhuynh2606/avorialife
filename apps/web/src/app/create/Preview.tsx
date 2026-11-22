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
  preset?: { colors: PresetColors; clip: string };
  /** Chrome không màn hình không vẽ kịp WebGPU khi chụp kiểm. */
  forceWebGL?: boolean;
}

export default function Preview({ appearance, outfit, preset, forceWebGL }: PreviewProps) {
  return (
    <div style={{ height: 300, borderRadius: 20, overflow: "hidden" }}>
      <Canvas
        camera={{ position: [2.2, 1.7, 3], fov: 35 }}
        gl={async (props) => {
          const renderer = new THREE.WebGPURenderer({
            ...(props as object),
            antialias: true,
            forceWebGL,
          });
          await renderer.init();
          return renderer;
        }}
        onCreated={({ camera }) => camera.lookAt(0, 0.8, 0)}
      >
        <color attach="background" args={["#e3efda"]} />
        <hemisphereLight args={["#ffffff", "#b6c8a8", 2]} />
        <directionalLight position={[3, 5, 4]} intensity={2} />
        {preset ? (
          <Suspense fallback={null}>
            <PresetAvatar colors={preset.colors} clip={preset.clip} />
          </Suspense>
        ) : (
          <Character appearance={appearance} outfit={outfit} />
        )}
      </Canvas>
    </div>
  );
}
