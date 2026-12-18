import { useMemo } from "react";
import {
  cameraProjectionMatrix,
  modelViewMatrix,
  positionLocal,
  vec4,
} from "three/tsl";
import * as THREE from "three/webgpu";
import { useDispose } from "../hooks/use-dispose";
import { treeDetailMask } from "../trees";
import type { buildCityDetailPlan } from "./city-detail-plan";
import { kit } from "./landmark-kit";

import { HANOI_SKYLINE, LOW_ROOFS } from "./skyline.generated";

type TreeGroups = ReturnType<typeof buildCityDetailPlan>["treeGroups"];

export function buildSkyline(groups: TreeGroups) {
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
  // Use the same roots as the near trees. The proxy stays above the trunk throughout the fade.
  const trees = kit();
  for (const { kind, instances } of groups) {
    const tall = kind === "sau" || kind === "hoasua";
    for (const { position: [x, y, z], scale, rotationY } of instances) {
      const radius = (kind === "banyan" ? 6 : tall ? 2.7 : 3.6) * scale;
      const height = y + (tall ? 5.8 : 4.5) * scale;
      trees.add(
        new THREE.IcosahedronGeometry(1)
          .rotateY(rotationY)
          .scale(radius, 1.65 * scale, radius)
          .translate(x, height, z),
        Math.sin(x) > 0 ? "#546c50" : "#495e41",
      );
      trees.add(
        new THREE.IcosahedronGeometry(1)
          .rotateY(-rotationY)
          .scale(radius * 0.8, 1.45 * scale, radius * 0.75)
          .translate(x + 0.3 * radius, height + scale, z),
        Math.sin(z) > 0 ? "#76935b" : "#668361",
      );
    }
  }
  return { shell: shell.done(), lights: lights.done(), trees: trees.done() };
}

// Đẩy riêng lớp nền ra sát far plane, giữ góc nhìn và parallax thật cả trên mobile.
// z/w tăng theo khoảng cách, nằm sau đường phố và trước bầu trời.
function distantMaterial() {
  const m = new THREE.MeshBasicNodeMaterial({ vertexColors: true, fog: false });
  const view = modelViewMatrix.mul(vec4(positionLocal, 1));
  const clip = cameraProjectionMatrix.mul(view);
  m.vertexNode = vec4(clip.xy, clip.w.sub(0.28), clip.w);
  return m;
}
interface HanoiSkylineProps {
  night: number;
  groups: TreeGroups;
}

export function HanoiSkyline({ night, groups }: HanoiSkylineProps) {
  const city = useMemo(
    () => {
      const leaves = new THREE.MeshBasicNodeMaterial({ vertexColors: true });
      leaves.maskNode = treeDetailMask().not();
      return { ...buildSkyline(groups), leaves, wall: distantMaterial(), windows: distantMaterial() };
    },
    [groups],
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
