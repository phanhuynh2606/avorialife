import { useMemo } from "react";
import {
  cameraProjectionMatrix,
  modelViewMatrix,
  positionLocal,
  smoothstep,
  vec4,
} from "three/tsl";
import * as THREE from "three/webgpu";
import { useDispose } from "../hooks/use-dispose";
import { OSM_PARK_TREES } from "./osm-park-trees";
import { kit } from "./landmark-kit";

import { HANOI_SKYLINE, LOW_ROOFS } from "./skyline.generated";

export function buildSkyline() {
  const shell = kit(),
    lights = kit();
  const walls = [
    "#b3c7ce",
    "#e0c398",
    "#95b5c8",
    "#ddceb8",
    "#d3c7b3",
    "#ccd5d9",
  ];
  // Chỉ dựng hình bao mái ngoài vành đai. Tile ghi mặc định 5 m cho đa số nhà thấp.
  const roofs = ["#adaba2", "#c8bcad", "#a2acad", "#b5bbb4", "#cab0a1"];
  for (const [i, ring] of LOW_ROOFS.entries()) {
    const shape = new THREE.Shape(
      ring.map(([x, z]) => new THREE.Vector2(x, -z)),
    );
    shell.add(
      new THREE.ExtrudeGeometry(shape, {
        depth: 5,
        bevelEnabled: false,
      }).rotateX(-Math.PI / 2),
      roofs[i % roofs.length]!,
    );
  }
  // Các dải kính nền xa chỉ cần mặt ngoài, không tốn 12 tam giác cho mỗi hộp.
  for (const [x, z, w, d, h, yaw] of HANOI_SKYLINE) {
    const stone = walls[Math.abs(x + z) % walls.length]!;
    shell.at(yaw, x, z, () => {
      const floors = Math.round(h / 3.8),
        pitch = h / floors;
      shell.box(w, h - 3, d, 0, 0, 0, stone);
      shell.box(w * 0.7, 3, d * 0.65, 0, h - 3, 0, "#bcc8c6");
      shell.box(w * 0.94, 0.85, d * 0.94, 0, h - 3, 0, "#eff1e7");
      for (let side = 0; side < 4; side++) {
        const span = side % 2 ? d : w,
          front = (side % 2 ? w : d) / 2;
        const bays = Math.round(span / 6),
          step = (span - 2) / bays;
        shell.at((side * Math.PI) / 2, 0, 0, () =>
          lights.at(yaw + (side * Math.PI) / 2, x, z, () => {
            for (let i = 1; i < bays; i++)
              shell.add(
                new THREE.PlaneGeometry(0.42, h - 4).translate(
                  -span / 2 + 1 + step * i,
                  (h - 4) / 2,
                  front + 0.28,
                ),
                stone,
              );
            for (let row = 1; row < floors - 1; row++) {
              const y = row * pitch;
              shell.add(
                new THREE.PlaneGeometry(span - 2, pitch * 0.7).translate(
                  0,
                  y + pitch * 0.35,
                  front + 0.12,
                ),
                row % 4 === 0 ? "#829da9" : "#93acb5",
              );
              if ((row + side) % 3 !== 0) {
                const col = (row * 7 + side * 5) % bays;
                lights.add(
                  new THREE.PlaneGeometry(step - 0.55, pitch * 0.6).translate(
                    (col - (bays - 1) / 2) * step,
                    y + 0.12 + pitch * 0.3,
                    front + 0.36,
                  ),
                  "#ffe0a2",
                );
              }
            }
          }),
        );
      }
    });
  }
  // Leaf cards biến mất sau 90–105 m. Giữ đường viền tán theo các gốc OSM.
  const trees = kit();
  for (const { points } of OSM_PARK_TREES) {
    for (const [x, z] of points) {
      const radius = 4.2 + Math.sin(x * 3 + z) * 1.25;
      const green = Math.sin(x) > 0;
      trees.add(
        new THREE.IcosahedronGeometry(1)
          .scale(radius * 1.55, radius * 0.74, radius * 1.5)
          .translate(x, radius * 0.57, z),
        green ? "#546c50" : "#495e52",
      );
      trees.add(
        new THREE.IcosahedronGeometry(1)
          .rotateZ(x)
          .scale(radius * 1.13, radius * 0.84, radius)
          .translate(x + Math.sin(z) * 2, radius * 1.22, z + 1),
        green ? "#76936b" : "#668371",
      );
      trees.add(
        new THREE.IcosahedronGeometry(1)
          .rotateX(z)
          .scale(radius, radius * 0.75, radius)
          .translate(x - 2, radius * 0.98, z - 2),
        green ? "#677e51" : "#587961",
      );
    }
  }
  return { shell: shell.done(), lights: lights.done(), trees: trees.done() };
}

// Đẩy riêng lớp nền ra sát far plane, giữ góc nhìn và parallax thật cả trên mobile.
// z/w tăng theo khoảng cách, nằm sau đường phố và trước bầu trời.
function distantMaterial(canopy = false) {
  const m = new THREE.MeshBasicNodeMaterial({ vertexColors: true, fog: false });
  const view = modelViewMatrix.mul(vec4(positionLocal, 1));
  const clip = cameraProjectionMatrix.mul(view);
  if (canopy) {
    const rise = smoothstep(68, 98, view.xyz.length());
    const crown = modelViewMatrix.mul(
      vec4(
        positionLocal.x,
        positionLocal.y.sub(rise.oneMinus().mul(15)),
        positionLocal.z,
        1,
      ),
    );
    const projected = cameraProjectionMatrix.mul(crown);
    m.vertexNode = vec4(projected.xy, projected.w.sub(0.65), projected.w);
    return m;
  }
  m.vertexNode = vec4(clip.xy, clip.w.sub(0.28), clip.w);
  return m;
}
export function HanoiSkyline({ night }: { night: number }) {
  const city = useMemo(
    () => ({
      ...buildSkyline(),
      leaves: distantMaterial(true),
      wall: distantMaterial(),
      windows: distantMaterial(),
    }),
    [],
  );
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
