"use client";

import { Canvas, extend } from "@react-three/fiber";
import { Character, type Appearance, type Outfit } from "@avoria/game-client";
import * as THREE from "three/webgpu";

extend(THREE as never);

interface PreviewProps {
  appearance: Appearance;
  outfit: Outfit;
}

export default function Preview({ appearance, outfit }: PreviewProps) {
  return (
    <div style={{ height: 300, borderRadius: 20, overflow: "hidden" }}>
      <Canvas
        camera={{ position: [2.2, 1.7, 3], fov: 35 }}
        gl={async (props) => {
          const renderer = new THREE.WebGPURenderer({
            ...(props as object),
            antialias: true,
          });
          await renderer.init();
          return renderer;
        }}
        onCreated={({ camera }) => camera.lookAt(0, 0.8, 0)}
      >
        <color attach="background" args={["#e3efda"]} />
        <hemisphereLight args={["#ffffff", "#b6c8a8", 2]} />
        <directionalLight position={[3, 5, 4]} intensity={2} />
        <Character appearance={appearance} outfit={outfit} />
      </Canvas>
    </div>
  );
}
