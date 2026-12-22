import { useMemo } from "react";
import {
  cameraNear,
  cameraProjectionMatrix,
  modelViewMatrix,
  positionLocal,
  vec4,
} from "three/tsl";
import * as THREE from "three/webgpu";
import { useDispose } from "../hooks/use-dispose";
import { treeDetailMask } from "../trees";
import { buildSkyline, restoreSkyline, type SkylineData } from "./skyline";

// Đẩy riêng lớp nền ra sát far plane, giữ góc nhìn và parallax thật cả trên mobile.
// z/w tăng theo khoảng cách, nằm sau đường phố và trước bầu trời.
// Độ sâu bám camera.near: cam buồng lái (0.05) và PhotoMode (0.1) hạ near, hằng số cứng làm skyline vẽ đè phố thật.
function distantMaterial() {
  const m = new THREE.MeshBasicNodeMaterial({ vertexColors: true, fog: false });
  const view = modelViewMatrix.mul(vec4(positionLocal, 1));
  const clip = cameraProjectionMatrix.mul(view);
  m.vertexNode = vec4(clip.xy, clip.w.sub(cameraNear.mul(0.8)), clip.w);
  return m;
}
interface HanoiSkylineProps {
  night: number;
  groups: Parameters<typeof buildSkyline>[0];
  data?: SkylineData;
}

export function HanoiSkyline({ night, groups, data }: HanoiSkylineProps) {
  const city = useMemo(() => {
    const leaves = new THREE.MeshBasicNodeMaterial({ vertexColors: true });
    leaves.maskNode = treeDetailMask().not();
    return {
      ...(data ? restoreSkyline(data) : buildSkyline(groups)),
      leaves,
      wall: distantMaterial(),
      windows: distantMaterial(),
    };
  }, [groups, data]);
  useDispose(city, (parts) =>
    Object.values(parts).forEach((item) => item.dispose()),
  );
  city.wall.color.setRGB(1 - night * 0.94, 1 - night * 0.9, 1 - night * 0.8);
  city.leaves.color.setScalar(1 - night * 0.91);
  city.windows.color.setScalar(0.64 + night * 0.78);
  return (
    <group name="hanoi-skyline">
      <mesh
        geometry={city.trees}
        material={city.leaves}
        frustumCulled={false}
      />
      <mesh geometry={city.shell} material={city.wall} frustumCulled={false} />
      <mesh
        geometry={city.lights}
        material={city.windows}
        frustumCulled={false}
      />
    </group>
  );
}
