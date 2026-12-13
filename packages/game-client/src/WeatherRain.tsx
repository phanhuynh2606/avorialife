import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { HANOI_SURFACE, toHanoiWorld } from "@avoria/game-config";
import { citySurfaceHeight } from "./city-surface";
import { DONG_KINH_SQUARE, FOUNTAIN_SCALE } from "./hanoi/city-prop-placements";
import type { Quality } from "./world";

const RAIN_COUNT: Record<Quality, number> = {
  Thấp: 320,
  Trung: 640,
  Cao: 1000,
};
const RADIUS = 12;
const HEIGHT = 10;
const WIND = 0.12;
const SPLASH_SECONDS = 0.24;
const SQUARE = toHanoiWorld(DONG_KINH_SQUARE);

function rainGround(x: number, z: number) {
  // Nền lát và bể trong GLB cao hơn mặt đường đi bộ.
  const radius = Math.hypot(x - SQUARE.x, z - SQUARE.y) / FOUNTAIN_SCALE;
  if (radius < 1.25) return HANOI_SURFACE.ground + 4.12;
  if (radius < 2.65) return HANOI_SURFACE.ground + 2.63;
  if (radius < 4.84) return HANOI_SURFACE.ground + 0.56;
  const ground = citySurfaceHeight(x, z);
  return radius <= 13 ? Math.max(ground, HANOI_SURFACE.ground + 0.058) : ground;
}

interface WeatherRainProps {
  quality: Quality;
  city: boolean;
}

export function WeatherRain({ quality, city }: WeatherRainProps) {
  const count = RAIN_COUNT[quality];
  const streaks = useRef<THREE.InstancedMesh>(null);
  const splashes = useRef<THREE.InstancedMesh>(null);
  const { drops, dummy, tint } = useMemo(() => {
    const drops = Array.from({ length: count }, (_, i) => ({
      x: Infinity,
      z: Infinity,
      ground: 0,
      height: 0,
      sampled: false,
      speed: 10 + (i % 6),
      length: 0.18 + (i % 7) * 0.025,
    }));
    return { drops, dummy: new THREE.Object3D(), tint: new THREE.Color() };
  }, [count, city]);

  useFrame(({ camera, gl }, delta) => {
    const rain = streaks.current;
    const rings = splashes.current;
    if (!rain || !rings) return;
    const { x, z } = camera.position;
    const dt = Math.min(delta, 0.1);
    const pixelScale = THREE.MathUtils.clamp(
      window.devicePixelRatio / gl.getPixelRatio(),
      1,
      1.6,
    );
    let falling = 0;
    let impacts = 0;
    for (const drop of drops) {
      drop.height -= drop.speed * dt;
      const outside =
        Math.abs(drop.x - x) > RADIUS || Math.abs(drop.z - z) > RADIUS;
      // Chốt điểm chạm trong world space để vòng nước không trượt theo camera.
      if (outside || drop.height < drop.ground - SPLASH_SECONDS * drop.speed) {
        drop.x = x + (Math.random() - 0.5) * 2 * RADIUS;
        drop.z = z + (Math.random() - 0.5) * 2 * RADIUS;
        drop.height = outside ? Math.random() * HEIGHT : HEIGHT;
        drop.ground = 0;
        drop.sampled = !city;
      }
      // Rải truy vấn mặt đường qua nhiều frame khi vừa bật mưa.
      if (
        !drop.sampled &&
        (drop.height < 1.5 ||
          (Math.abs(drop.x - SQUARE.x) < 5 && Math.abs(drop.z - SQUARE.y) < 5))
      ) {
        drop.ground = rainGround(drop.x, drop.z);
        drop.sampled = true;
      }
      const height = drop.height - drop.ground;
      const dx = drop.x - Math.max(0, height) * WIND - x;
      const dz = drop.z - z;
      const distance = Math.sqrt(dx * dx + dz * dz);
      if (distance < 1) continue;
      if (height > 0) {
        const width = Math.min(0.012, distance * 0.0016) * pixelScale;
        dummy.position.set(x + dx, drop.height, drop.z);
        dummy.rotation.z = Math.atan(WIND);
        dummy.scale.set(width, drop.length, width);
        dummy.updateMatrix();
        rain.setMatrixAt(falling++, dummy.matrix);
      } else {
        const age = -height / (drop.speed * SPLASH_SECONDS);
        if (age >= 1) continue;
        const lift = 0.022 * Math.sin(Math.PI * age);
        const radius = 0.035 + age * 0.14;
        dummy.position.set(drop.x, drop.ground + 0.012 + lift / 2, drop.z);
        dummy.rotation.z = 0;
        dummy.scale.set(radius, 0.004 + lift, radius);
        dummy.updateMatrix();
        rings.setMatrixAt(impacts, dummy.matrix);
        rings.setColorAt(impacts++, tint.setScalar(1 - age));
      }
    }
    rain.count = falling;
    rings.count = impacts;
    rain.instanceMatrix.needsUpdate = rings.instanceMatrix.needsUpdate = true;
    if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh
        ref={streaks}
        args={[undefined, undefined, count]}
        frustumCulled={false}
      >
        <coneGeometry args={[0.5, 1, 4, 1, true]} />
        <meshBasicMaterial
          color="#d4eeff"
          transparent
          opacity={0.55}
          depthWrite={false}
        />
      </instancedMesh>
      <instancedMesh
        ref={splashes}
        args={[undefined, undefined, count]}
        frustumCulled={false}
      >
        <cylinderGeometry args={[1, 0.84, 1, 10, 1, true]} />
        <meshBasicMaterial
          color="#bce5ff"
          side={THREE.DoubleSide}
          forceSinglePass
          blending={THREE.AdditiveBlending}
          transparent
          opacity={0.4}
          depthWrite={false}
        />
      </instancedMesh>
    </>
  );
}
