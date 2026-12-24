// Bầu trời vẽ bằng công thức: dải màu theo giờ, quầng nắng, mây bông có mặt sáng mặt tối.
// Cùng dải màu đó làm ánh phản chiếu cho kính, sơn xe, đá, gạch ngoài trời nên không cần ảnh môi trường.
import type { WeatherCode } from "@avoria/game-config";
import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo } from "react";
import * as THREE from "three/webgpu";
import {
  cameraProjectionMatrix, cameraViewMatrix, dot, exp, float, Fn, max, mix, normalize, positionLocal, pow,
  roughness, smoothstep, texture, time, uniform, vec3, vec4,
} from "three/tsl";
import { UP, WEATHER_LOOK, type Light } from "./daylight";
import { useDispose } from "./hooks/use-dispose";

const CLOUD_SIZE = 256;
let cloudPixels: THREE.DataTexture | undefined;

/** Ảnh mây lặp liền mép: nhiều lớp ô tròn chồng nhau cho ra cụm mây bông. */
function cloudTexture() {
  if (cloudPixels) return cloudPixels;
  const data = new Uint8Array(CLOUD_SIZE * CLOUD_SIZE);
  const hash = (x: number, y: number, k: number) => {
    const n = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const puffs = (u: number, v: number, cells: number) => {
    const x = u * cells, y = v * cells, cx = Math.floor(x), cy = Math.floor(y);
    let near = 2;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const wx = (cx + i + cells) % cells, wy = (cy + j + cells) % cells;
      const dx = cx + i + hash(wx, wy, cells) - x, dy = cy + j + hash(wx, wy, cells + 9) - y;
      near = Math.min(near, dx * dx + dy * dy);
    }
    return 1 - Math.min(1, Math.sqrt(near));
  };
  for (let y = 0; y < CLOUD_SIZE; y++) for (let x = 0; x < CLOUD_SIZE; x++) {
    const u = x / CLOUD_SIZE, v = y / CLOUD_SIZE;
    const value = puffs(u, v, 5) * 0.52 + puffs(u, v, 11) * 0.27 + puffs(u, v, 23) * 0.14 + puffs(u, v, 47) * 0.07;
    data[y * CLOUD_SIZE + x] = Math.round(value * 255);
  }
  cloudPixels = new THREE.DataTexture(data, CLOUD_SIZE, CLOUD_SIZE, THREE.RedFormat);
  cloudPixels.wrapS = cloudPixels.wrapT = THREE.RepeatWrapping;
  cloudPixels.minFilter = THREE.LinearMipmapLinearFilter;
  cloudPixels.magFilter = THREE.LinearFilter;
  cloudPixels.generateMipmaps = true;
  cloudPixels.needsUpdate = true;
  return cloudPixels;
}

function createSky() {
  const top = uniform(new THREE.Color());
  const horizon = uniform(new THREE.Color());
  const glow = uniform(new THREE.Color());
  const sun = uniform(new THREE.Vector3(0, 1, 0));
  const cover = uniform(0.4);
  const shade = uniform(0.3);
  const day = uniform(1);
  const reflect = uniform(1);

  // Nhân đỉnh trời lên để sau bước nén sáng của cả khung hình vẫn xanh trong, không xỉn.
  const skyColor = (dir: THREE.Node<"vec3">) => mix(horizon, top.mul(1.55), float(1).sub(exp(max(dir.y, 0).mul(-5.5))));

  const clouds = cloudTexture();
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, fog: false });
  material.colorNode = Fn(() => {
    const dir = normalize(positionLocal).toVar();
    const up = max(dir.y, 0);
    const base = skyColor(dir).toVar();
    const facing = max(dot(dir, sun), 0).toVar();
    base.addAssign(glow.mul(pow(facing, 9).mul(0.22).add(pow(facing, 90).mul(0.45))));
    base.addAssign(glow.mul(smoothstep(0.99935, 0.9997, facing).mul(6)));
    // Mây nằm trên một mặt phẳng cong nhẹ, cụm gần chân trời nhỏ và mờ dần vào sương.
    const plane = dir.xz.div(up.add(0.38)).mul(0.3).add(time.mul(0.0011));
    const detail = texture(clouds, plane.mul(2.7).add(0.31)).r.mul(0.24);
    const field = (offset: THREE.Node<"vec2">) => texture(clouds, offset).r.mul(0.76).add(detail);
    const here = field(plane).toVar();
    const edge = float(0.72).sub(cover.mul(0.42)).toVar();
    const mask = smoothstep(edge, edge.add(0.11), here).mul(smoothstep(0.03, 0.2, dir.y));
    // So độ dày với điểm lệch về phía nắng: mỏng dần về phía nắng là mặt sáng, dày lên là mặt tối.
    const lit = here.sub(field(plane.add(sun.xz.mul(0.035)))).mul(3.2).add(0.68).clamp(0, 1);
    const dark = mix(top, horizon, 0.7).mul(float(1.05).sub(shade.mul(0.62)));
    const bright = mix(vec3(1), glow, 0.35).mul(float(1.9).sub(shade.mul(1.75)));
    base.assign(mix(base, mix(dark, bright, lit), mask.mul(0.94)));
    return vec4(base, day);
  })();
  material.vertexNode = Fn(() => {
    // Trời luôn quanh camera và nằm sau mọi vật.
    const clip = cameraProjectionMatrix.mul(vec4(cameraViewMatrix.mul(vec4(positionLocal, 0)).xyz, 1)).toVar();
    clip.z.assign(clip.w);
    return clip;
  })();

  const environment = (Fn((builder: { context: { getUV(): THREE.Node<"vec3">; getTextureLevel(): THREE.Node<"float"> } }) => {
    const level = builder.context.getTextureLevel();
    // Phần ánh trời tỏa đều đã có hemisphereLight lo; ở đây chỉ thêm ánh phản chiếu.
    if (level !== (roughness as unknown)) return vec3(0);
    const dir = builder.context.getUV();
    const sky = skyColor(dir);
    // Sát chân trời thường là nhà và cây chứ không phải trời trống.
    const around = mix(horizon.mul(0.3), sky, smoothstep(level.mul(-0.5).add(0.02), level.mul(0.5).add(0.22), dir.y));
    // Mặt nhám như cỏ, vữa, vải gần như không ăn phản chiếu, nếu không cả sân bị phủ một lớp xanh lạnh.
    return around.mul(reflect).mul(mix(1, 0.12, smoothstep(0.35, 0.85, level)));
  }) as unknown as () => THREE.Node<"vec3">)();
  return { material, environment, top, horizon, glow, sun, cover, shade, day, reflect };
}

/** `reflect`: độ mạnh ánh trời phản chiếu lên đồ vật; bỏ trống thì cảnh không có phản chiếu. */
export function Sky({ light, weather, reflect }: { light: Light; weather?: WeatherCode; reflect?: number }) {
  const scene = useThree((state) => state.scene);
  const sky = useMemo(createSky, []);
  useDispose(sky, (s) => s.material.dispose());
  const reflective = reflect !== undefined;
  useLayoutEffect(() => {
    if (!reflective) return;
    const target = scene as THREE.Scene & { environmentNode?: THREE.Node<"vec3"> | null };
    target.environmentNode = sky.environment;
    return () => { target.environmentNode = null; };
  }, [scene, sky, reflective]);
  useLayoutEffect(() => {
    sky.top.value.set(light.skyTop);
    sky.horizon.value.set(light.fog);
    sky.glow.value.set(light.color);
    // Giữ mặt trời ở đúng phương khi đèn chuyển sang trăng.
    sky.sun.value.fromArray(light.sun).applyAxisAngle(UP, -Math.PI * light.night);
    if (light.night > 0) sky.sun.value.y = 1.5 - 9 * light.night;
    sky.sun.value.normalize();
    const look = weather ? WEATHER_LOOK[weather] : undefined;
    sky.cover.value = look?.cloud ?? 0.4;
    sky.shade.value = look?.density ?? 0.4;
    sky.day.value = 1 - light.night;
  }, [sky, light, weather]);
  useEffect(() => { sky.reflect.value = reflect ?? 0; }, [sky, reflect]);
  return (
    <mesh material={sky.material} visible={light.night < 1} renderOrder={-1} frustumCulled={false}>
      <boxGeometry />
    </mesh>
  );
}
