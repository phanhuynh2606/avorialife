import { useMemo } from "react";
import * as THREE from "three/webgpu";
import { useDispose } from "../hooks/use-dispose";
import { useNearbyInstances } from "../hooks/use-nearby-instances";
import { CHUNK } from "./ChunkedMesh";
import { merge, paintGeometry } from "./geo-utils";
import { buildStreetProp } from "./street-props";
import { BIKE_PAINT, type PropKind, type SidewalkPlacement } from "./sidewalk-plan";
export { planSidewalkLife } from "./sidewalk-plan";

interface SidewalkLifeProps {
  detail?: "full" | "low";
  showVignettes?: boolean;
  placements: SidewalkPlacement[];
}

function propGeometry(kind: PropKind, variant: number, low: boolean) {
  if (kind === "bicycle") {
    return buildStreetProp("xe-dap-hoa").solid.clone().translate(0, 0.025, 0);
  }
  if (!low && (kind === "vendor" || kind === "cart")) {
    const geometry = buildStreetProp(
      kind === "vendor" ? "ganh-hang" : "xe-banh-mi",
    ).solid.clone();
    if (kind === "cart") {
      // Co gọn tay đẩy và mái theo chiều sâu để xe bán hàng vừa dải bó vỉa.
      geometry.scale(1, 1, 0.84).translate(0, 0.025, 0.05);
    }
    return geometry;
  }

  const parts: THREE.BufferGeometry[] = [];
  const rubber = "#262626";
  const metal = "#a5acaa";
  const box = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: string,
  ) =>
    parts.push(
      paintGeometry(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color),
    );
  const turn = (
    top: number,
    bottom: number,
    h: number,
    x: number,
    y: number,
    z: number,
    color: string,
    wheel = false,
  ) => {
    const geometry = new THREE.CylinderGeometry(top, bottom, h, low ? 6 : 12);
    if (wheel) geometry.rotateX(Math.PI / 2);
    parts.push(paintGeometry(geometry.translate(x, y, z), color));
  };

  if (kind === "motorbike") {
    // Bản đỗ mô phỏng Honda Cub; moto_classic.glb có 30 nghìn tam giác mỗi xe.
    const paint = BIKE_PAINT[variant]!;
    for (const x of [-0.63, 0.63]) {
      turn(0.25, 0.25, 0.1, x, 0.25, 0, rubber, true);
      if (!low) turn(0.17, 0.17, 0.106, x, 0.25, 0, metal, true);
    }
    box(0.74, 0.35, 0.37, -0.29, 0.5, 0, paint);
    box(0.54, 0.08, 0.32, 0.12, 0.33, 0, rubber);
    box(0.18, 0.58, 0.42, 0.46, 0.54, 0, "#ece4d1");
    box(0.65, 0.095, 0.32, -0.35, 0.75, 0, rubber);
    box(0.2, 0.15, 0.4, 0.44, 0.92, 0, paint);
    box(0.05, 0.083, 0.2, 0.56, 0.93, 0, "#f9e8ab");
    box(0.06, 0.07, 0.65, 0.41, 0.96, 0, rubber);
    if (!low) {
      box(0.05, 0.07, 0.19, -0.68, 0.63, 0, "#aa3a2a");
      box(0.42, 0.07, 0.08, -0.42, 0.28, 0.17, metal);
      for (const z of [-0.28, 0.28]) {
        box(0.018, 0.17, 0.018, 0.44, 1.04, z, metal);
        box(0.035, 0.045, 0.11, 0.44, 1.14, z, rubber);
      }
    }
  } else if (kind === "tea") {
    for (const [x, y, width, depth, color] of [
      [-0.58, 0.27, 0.32, 0.32, "#c8362d"],
      [0, 0.43, 0.48, 0.48, "#256eaa"],
      [0.58, 0.26, 0.32, 0.32, "#306eaa"],
    ] as const) {
      box(width, 0.045, depth, x, y, 0, color);
      for (const sx of [-1, 1])
        for (const sz of [-1, 1])
          box(
            0.044,
            y,
            0.044,
            x + sx * (width / 2 - 0.029),
            y / 2,
            sz * (depth / 2 - 0.029),
            color,
          );
    }
    if (!low) {
      box(0.27, 0.017, 0.18, 0.02, 0.465, 0, metal);
      turn(0.062, 0.047, 0.15, -0.055, 0.539, 0, "#b23830");
      for (const x of [0.035, 0.107])
        turn(0.028, 0.021, 0.047, x, 0.493, 0.03, "#e4d0a0");
    }
  } else if (kind === "bin") {
    box(0.5, 0.74, 0.51, 0, 0.46, 0, "#33774d");
    box(0.56, 0.095, 0.61, 0, 0.864, 0.01, "#438757");
    for (const x of [-0.23, 0.23])
      turn(0.075, 0.075, 0.08, x, 0.075, -0.19, rubber, true);
    if (!low) box(0.17, 0.14, 0.008, 0, 0.58, 0.258, "#c3d5a8");
  } else if (kind === "cabinet") {
    box(0.64, 0.16, 0.44, 0, 0.08, 0, "#83827b");
    box(0.54, 0.78, 0.36, 0, 0.54, 0, "#929990");
    box(0.47, 0.64, 0.016, 0, 0.55, 0.185, "#a8aca3");
    if (!low) {
      box(0.024, 0.08, 0.022, 0.16, 0.51, 0.201, rubber);
      box(0.1, 0.09, 0.008, -0.03, 0.68, 0.2, "#e0bf51");
    }
  } else if (kind === "vendor") {
    box(1.75, 0.039, 0.04, 0, 1.08, 0, "#b58a53");
    for (const x of [-0.65, 0.65]) {
      turn(0.34, 0.24, 0.27, x, 0.135, 0, "#b08453");
      turn(0.22, 0.28, 0.09, x, 0.29, 0, "#d9a944");
      box(0.02, 0.8, 0.02, x, 0.67, 0, "#ab926e");
    }
  } else {
    for (const x of [-0.62, 0.62])
      turn(0.26, 0.26, 0.09, x, 0.26, 0, rubber, true);
    box(1.2, 0.57, 0.55, 0, 0.57, 0, metal);
    box(1.06, 0.26, 0.026, 0, 0.61, 0.285, "#b34d36");
    for (const x of [-0.54, 0.54]) box(0.04, 1.12, 0.44, x, 1.38, 0, "#bec4be");
    box(1.35, 0.08, 0.72, 0, 1.99, 0, "#c05c34");
  }
  return merge(parts)!;
}

export function SidewalkLife({ detail = "full", showVignettes = true, placements }: SidewalkLifeProps) {
  const batches = useMemo(() => {
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
    });
    const groups = new Map<string, SidewalkPlacement[]>();
    for (const p of placements) {
      if (!showVignettes && (p.kind === "tea" || p.kind === "vendor" || p.kind === "bicycle")) continue;
      const key = `${p.kind}:${p.variant}`;
      const group = groups.get(key) ?? [];
      group.push(p);
      groups.set(key, group);
    }
    const transform = new THREE.Object3D();
    const meshes = [...groups.values()].map((instances) => {
      const { kind, variant } = instances[0]!;
      const geometry = propGeometry(kind, variant, detail === "low");
      const mesh = new THREE.InstancedMesh(
        geometry,
        material,
        instances.length,
      );
      mesh.name = `sidewalk:${kind}:${variant}`;
      instances.forEach((p, index) => {
        transform.position.set(p.x, p.y, p.z);
        transform.rotation.y = p.yaw;
        transform.updateMatrix();
        mesh.setMatrixAt(index, transform.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.receiveShadow = true;
      return mesh;
    });
    return { material, meshes };
  }, [detail, placements, showVignettes]);
  useNearbyInstances(batches.meshes, CHUNK.streetDetailDistance);

  useDispose(batches, ({ material, meshes }) => {
    meshes.forEach((mesh) => {
      mesh.geometry.dispose();
      mesh.dispose();
    });
    material.dispose();
  });
  return (
    <group name="sidewalk life" userData={{ hanoiLayer: "sidewalk life" }}>
      {batches.meshes.map((mesh) => (
        <primitive key={mesh.uuid} object={mesh} />
      ))}
    </group>
  );
}
