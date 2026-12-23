"use client";

import { DecorLayer, FARM, House, Lamps, lightAt, PondWater, Sky, Surroundings, Tree, Yard, type GameBridge, type HouseLevel } from "@avoria/game-client";
import { OrbitControls } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Suspense, useEffect, useRef, useState } from "react";
import { WebGPURenderer } from "three/webgpu";

const DAY_HOUR = 9;
const NIGHT_HOUR = 20;
const PLAQUE = "Phúc Lộc Thọ";
const LOOK_AT = { wide: [0, 1.1, -7], phone: [1.4, 0.9, -7] } satisfies Record<string, [number, number, number]>;
const SUN_REACH = 26;

interface YardSceneProps {
  bridge: GameBridge;
  level: HouseLevel;
  night: boolean;
  /** Máy yếu và điện thoại: bỏ bóng đổ, ít cỏ hơn. */
  light: boolean;
}

/** Nhà, ao, rào và đồ trang trí lấy nguyên từ game; ngừng vẽ khi cuộn khỏi màn hình. */
export default function YardScene({ bridge, level, night, light }: YardSceneProps) {
  const frame = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(true);
  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => setSeen(entry!.isIntersecting));
    watcher.observe(frame.current!);
    return () => watcher.disconnect();
  }, []);
  const sky = lightAt(night ? NIGHT_HOUR : DAY_HOUR);
  return (
    <div ref={frame} style={{ position: "absolute", inset: 0 }}>
      <Canvas
        frameloop={seen ? "always" : "never"}
        shadows={light ? false : "percentage"}
        dpr={[1, light ? 1.25 : 1.5]}
        camera={{ position: [8.4, 4.4, 4.2], fov: 42, far: 900 }}
        gl={async (props) => {
          const renderer = new WebGPURenderer({ ...(props as object), antialias: true });
          await renderer.init();
          return renderer;
        }}
      >
        <color attach="background" args={[sky.fog]} />
        <fog attach="fog" args={[sky.fog, 60, 240]} />
        <Sky sun={sky.sun} night={sky.night} />
        <hemisphereLight args={["#ffffff", "#6f7f52", 1]} color={sky.hemiSky} intensity={sky.hemi} />
        <directionalLight
          position={sky.sun}
          color={sky.color}
          intensity={sky.intensity}
          castShadow={!light}
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-SUN_REACH}
          shadow-camera-right={SUN_REACH}
          shadow-camera-top={SUN_REACH}
          shadow-camera-bottom={-SUN_REACH}
          shadow-bias={-0.0005}
        />
        <Yard unlocked={6} houseLevel={level} quality={light ? "Thấp" : "Trung"} />
        <Surroundings low={light} night={sky.night} />
        <Lamps night={sky.night} spotLights={2} portLights={!light} />
        <PondWater reflect={false} night={sky.night} />
        <House position={FARM.house} level={level} inscription={PLAQUE} />
        <Suspense fallback={null}>
          <Tree kind="starfruit" position={FARM.tree} scale={1.15} />
        </Suspense>
        <DecorLayer bridge={bridge} castShadow={!light} night={sky.night} />
        <OrbitControls target={light ? LOOK_AT.phone : LOOK_AT.wide} enablePan={false} enableZoom={false} minPolarAngle={0.5} maxPolarAngle={1.45} />
      </Canvas>
    </div>
  );
}
