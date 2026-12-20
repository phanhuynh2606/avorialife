import { useMemo, useRef } from "react";
import { extend, useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { attribute, cameraPosition, instanceIndex, positionGeometry, step, uniform, vec2, vec3 } from "three/tsl";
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
const SPAN = RADIUS * 2;
const HEIGHT = 10;
const WIND = 0.12;
const SPLASH_SECONDS = 0.24;
const SQUARE = toHanoiWorld(DONG_KINH_SQUARE);

export function rainGround(x: number, z: number) {
  // Nền lát và bể trong GLB cao hơn mặt đường đi bộ.
  const radius = Math.hypot(x - SQUARE.x, z - SQUARE.y) / FOUNTAIN_SCALE;
  if (radius < 1.25) return HANOI_SURFACE.ground + 4.12;
  if (radius < 2.65) return HANOI_SURFACE.ground + 2.63;
  if (radius < 4.84) return HANOI_SURFACE.ground + 0.56;
  const ground = citySurfaceHeight(x, z);
  return radius <= 13 ? Math.max(ground, HANOI_SURFACE.ground + 0.058) : ground;
}

export function wrapRain(value: number, center: number) {
  return value - SPAN * Math.floor((value - center + RADIUS) / SPAN);
}

const RainMaterial = extend(THREE.MeshBasicNodeMaterial);

// Move each impact to a different part of the tile on the next fall.
const SHIFT_X = 7;
const SHIFT_Z = 11;

function createRain(count: number) {
  const seeds = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
  const ground = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  const drops = Array.from({ length: count }, (_, i) => {
    seeds.setXYZW(i, Math.random() * SPAN, Math.random() * SPAN, Math.random(), 10 + i % 6);
    return { x: Infinity, z: Infinity };
  });
  const elapsed = uniform(0);
  const pixelScale = uniform(1);
  const seed = attribute("rainSeed", "vec4");
  const floorY = attribute("rainGround", "float");
  const spanY = seed.w.mul(SPLASH_SECONDS).add(HEIGHT);
  const cycle = seed.z.add(elapsed.mul(seed.w).div(spanY));
  const height = cycle.fract().mul(spanY).negate().add(HEIGHT);
  const anchor = seed.xy.add(vec2(SHIFT_X, SHIFT_Z).mul(cycle.floor().mod(SPAN)));
  const wind = height.sub(floorY).max(0).mul(WIND);
  const delta = anchor.sub(vec2(wind, 0)).sub(cameraPosition.xz);
  const offset = delta.sub(delta.add(RADIUS).div(SPAN).floor().mul(SPAN));
  const distance = offset.length();
  const visible = step(1, distance).mul(step(floorY, height));
  const width = distance.mul(0.0016).min(0.012).mul(pixelScale);
  const length = instanceIndex.toFloat().mod(7).mul(0.025).add(0.18);
  const dy = positionGeometry.y.mul(length);
  const cone = vec3(positionGeometry.x.mul(width).sub(dy.mul(WIND)), dy, positionGeometry.z.mul(width));
  const point = cameraPosition.xz.add(offset);
  const positionNode = vec3(point.x, height, point.y).add(cone.mul(visible));
  return {
    seeds, ground, drops, elapsed, pixelScale, positionNode,
    matrix: new THREE.Matrix4(), tint: new THREE.Color(), updateRings: false,
  };
}

interface WeatherRainProps {
  quality: Quality;
  city: boolean;
}

export function WeatherRain({ quality, city }: WeatherRainProps) {
  const count = RAIN_COUNT[quality];
  const splashes = useRef<THREE.InstancedMesh>(null);
  const rain = useMemo(() => createRain(count), [count, city]);

  useFrame(({ camera, gl }, delta) => {
    const { seeds, ground, drops, elapsed, pixelScale, matrix, tint } = rain;
    elapsed.value += Math.min(delta, 0.1);
    pixelScale.value = THREE.MathUtils.clamp(window.devicePixelRatio / gl.getPixelRatio(), 1, 1.6);
    const rings = splashes.current;
    rain.updateRings = !rain.updateRings;
    if (!rings || !rain.updateRings) return;

    const { x, z } = camera.position;
    const nearFountain = city && Math.abs(x - SQUARE.x) < RADIUS + 5 && Math.abs(z - SQUARE.y) < RADIUS + 5;
    let impacts = 0;
    let changed = false;
    for (let i = 0; i < count; i++) {
      const speed = seeds.getW(i);
      const spanY = HEIGHT + speed * SPLASH_SECONDS;
      const cycle = seeds.getZ(i) + elapsed.value * speed / spanY;
      const turn = Math.floor(cycle);
      const height = HEIGHT - (cycle - turn) * spanY;
      // Away from the fountain only low drops can reach the ground this frame.
      if (!nearFountain && height > 1.5 && ground.getX(i) < 1.5) continue;
      const drop = drops[i]!;
      const px = wrapRain(seeds.getX(i) + SHIFT_X * (turn % SPAN), x);
      const pz = wrapRain(seeds.getY(i) + SHIFT_Z * (turn % SPAN), z);
      if (city && (px !== drop.x || pz !== drop.z)) {
        drop.x = px;
        drop.z = pz;
        ground.setX(i, rainGround(px, pz));
        changed = true;
      }
      const y = ground.getX(i);
      const age = (y - height) / (speed * SPLASH_SECONDS);
      if (age < 0 || age >= 1 || (px - x) ** 2 + (pz - z) ** 2 < 1) continue;
      const lift = 0.022 * Math.sin(Math.PI * age);
      const radius = 0.035 + age * 0.14;
      matrix.makeScale(radius, 0.004 + lift, radius).setPosition(px, y + 0.012 + lift / 2, pz);
      rings.setMatrixAt(impacts, matrix);
      rings.setColorAt(impacts++, tint.setScalar(1 - age));
    }
    if (changed) ground.needsUpdate = true;
    rings.count = impacts;
    rings.instanceMatrix.needsUpdate = true;
    if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh args={[undefined, undefined, count]} frustumCulled={false}>
        <coneGeometry args={[0.5, 1, 4, 1, true]}>
          <primitive object={rain.seeds} attach="attributes-rainSeed" />
          <primitive object={rain.ground} attach="attributes-rainGround" />
        </coneGeometry>
        <RainMaterial
          positionNode={rain.positionNode}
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
