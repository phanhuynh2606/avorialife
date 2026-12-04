import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { useDispose } from "./hooks/use-dispose";
import type { Quality } from "./world";

// Đồ họa Thấp vẫn có mưa (ít hạt, 1 draw call): trước để 0 thì cùng chỗ máy này mưa, máy kia khô
const RAIN_COUNT: Record<Quality, number> = { Thấp: 140, Trung: 280, Cao: 520 };
const RADIUS = 17;
const HEIGHT = 19;

interface WeatherRainProps {
  quality: Quality;
}

export function WeatherRain({ quality }: WeatherRainProps) {
  const count = RAIN_COUNT[quality];
  return count > 0 ? <RainStreaks count={count} /> : null;
}

function RainStreaks({ count }: { count: number }) {
  const { mesh, drops, dummy } = useMemo(() => {
    const geometry = new THREE.BoxGeometry(0.024, 0.42, 0.024);
    const material = new THREE.MeshBasicMaterial({
      color: "#b9d7ee",
      opacity: 0.42,
      transparent: true,
      depthWrite: false,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const drops = Array.from({ length: count }, (_, index) => ({
      x: (((index * 0.61803399) % 1) - 0.5) * 2 * RADIUS,
      z: (((index * 0.41421356) % 1) - 0.5) * 2 * RADIUS,
      y: ((index * 0.75487767) % 1) * HEIGHT,
      speed: 10 + (index % 6),
    }));
    const dummy = new THREE.Object3D();
    dummy.rotation.z = 0.16;
    return { mesh, drops, dummy };
  }, [count]);
  useDispose(mesh, (resource) => {
    resource.dispose();
    resource.geometry.dispose();
    resource.material.dispose();
  });
  useFrame(({ camera, gl }, delta) => {
    // Màn lớn/độ nét cao bị hạ độ phân giải vẽ theo ngân sách megapixel: vệt 2,4 cm thành dưới 1 điểm ảnh rồi biến mất.
    // Nới bề ngang theo đúng tỉ lệ bị hạ để vệt mưa giữ độ dày trên màn hình như máy vẽ đủ độ phân giải.
    const widen = Math.max(1, window.devicePixelRatio / gl.getPixelRatio());
    dummy.scale.set(widen, 1, widen);
    mesh.position.set(
      camera.position.x,
      camera.position.y - 10,
      camera.position.z,
    );
    for (let i = 0; i < drops.length; i++) {
      const drop = drops[i]!;
      drop.y = (drop.y + HEIGHT - drop.speed * Math.min(delta, 0.1)) % HEIGHT;
      dummy.position.set(drop.x - drop.y * 0.16, drop.y, drop.z);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <primitive object={mesh} />;
}
