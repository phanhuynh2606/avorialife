import { useFrame } from "@react-three/fiber";
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import * as THREE from "three/webgpu";
import type { VehicleCode } from "@avoria/game-config";
import { useDispose } from "../hooks/use-dispose";

interface DriverWindowsProps {
  body: THREE.Group;
  view: RefObject<boolean>;
  kind: VehicleCode;
  band: [number, number];
  cowl?: [number, number];
}

// Kính và thân dùng chung atlas. Giữ nguyên bản GLB dùng chung cho xe khác và góc ngoài.
export function DriverWindows(props: DriverWindowsProps) {
  const [loaded, setLoaded] = useState(false);
  useFrame(() => {
    if (!loaded && props.view.current) setLoaded(true);
  });
  return loaded ? <OpenWindows {...props} /> : null;
}

function OpenWindows({ body, view, band, kind, cowl }: DriverWindowsProps) {
  const cover = useRef<THREE.Mesh>(null);
  const panes = useMemo(() => {
    const swaps: {
      mesh: THREE.Mesh;
      outside: THREE.BufferGeometry;
      inside: THREE.BufferGeometry;
    }[] = [];
    const [sill, roof] = band;
    body.updateWorldMatrix(true, true);
    const inverse = body.matrixWorld.clone().invert();
    const triangle = new THREE.Triangle();
    const normal = new THREE.Vector3();
    body.traverse((mesh) => {
      if (!(mesh instanceof THREE.Mesh) || mesh.name.startsWith("driver_cabin"))
        return;
      const outside = mesh.geometry;
      const position = outside.getAttribute("position");
      const uv = outside.getAttribute("uv");
      const matrix = new THREE.Matrix4().multiplyMatrices(
        inverse,
        mesh.matrixWorld,
      );
      if (!outside.boundingBox) outside.computeBoundingBox();
      const bounds = outside.boundingBox!.clone().applyMatrix4(matrix);
      if (bounds.max.y < sill || bounds.min.y > roof) return;
      const count = outside.index?.count ?? position.count;
      const keep: number[] = [];
      for (let i = 0; i < count; i += 3) {
        const a = outside.index?.getX(i) ?? i;
        const b = outside.index?.getX(i + 1) ?? i + 1;
        const c = outside.index?.getX(i + 2) ?? i + 2;
        triangle.a.fromBufferAttribute(position, a).applyMatrix4(matrix);
        triangle.b.fromBufferAttribute(position, b).applyMatrix4(matrix);
        triangle.c.fromBufferAttribute(position, c).applyMatrix4(matrix);
        const low = Math.min(triangle.a.y, triangle.b.y, triangle.c.y);
        const high = Math.max(triangle.a.y, triangle.b.y, triangle.c.y);
        if (low >= sill && high <= roof) {
          triangle.getNormal(normal);
          const area = triangle.getArea();
          if (kind === "sport" || kind === "supercar") {
            // Cùng ô màu kính trong atlas 16 cột.
            if (uv && Math.abs(uv.getX(a) - 0.15625) < 0.002) continue;
          } else if (kind === "fullsize_suv") {
            if (mesh.name.includes("Glass") || mesh.material.name === "Glass")
              continue;
          } else if (kind === "classic") {
            if (high - low > 0.04 && area > 0.003) continue;
          } else if (kind === "car" || kind === "jeep") {
            // Hai lớp kính và các mặt nối mỏng theo đường chéo, chừa trụ hai bên.
            const { a, b, c } = triangle;
            const width = Math.max(a.x, b.x, c.x) - Math.min(a.x, b.x, c.x);
            const depth = Math.max(a.z, b.z, c.z) - Math.min(a.z, b.z, c.z);
            if (
              mesh.material.name === "Glass" ||
              (high - low > 0.04 && (width > 0.35 || depth > 0.52))
            )
              continue;
          } else if (kind === "muscle" || kind === "supercar_ev") {
            if (Math.abs(normal.y) < 0.97 && high - low > 0.003) continue;
          } else if (
            Math.abs(normal.y) < 0.97 &&
            area > 0.012 &&
            high - low > 0.05
          )
            continue;
        }
        keep.push(a, b, c);
      }
      const lowerArmrest =
        kind === "fullsize_suv" && mesh.name.includes("Body_Body");
      if (!lowerArmrest && keep.length === count) return;
      const inside = outside.clone();
      inside.setIndex(keep);
      // Hạ mép bệ tì tay cũ thay vì khoét thủng ốp cửa bên trái.
      if (lowerArmrest) {
        const points = inside.getAttribute("position");
        const toMesh = matrix.clone().invert();
        const p = new THREE.Vector3();
        for (let i = 0; i < points.count; i++) {
          p.fromBufferAttribute(points, i).applyMatrix4(matrix);
          if (
            p.x < 0.39 ||
            p.x > 0.69 ||
            Math.abs(p.z) > 0.39 ||
            Math.abs(p.y - 1.15) > 0.02
          )
            continue;
          p.y = 0.96;
          p.applyMatrix4(toMesh);
          points.setXYZ(i, p.x, p.y, p.z);
        }
      }
      swaps.push({ mesh, outside, inside });
    });
    return swaps;
  }, [body, band, kind]);
  useFrame(() => {
    if (cover.current) cover.current.visible = view.current;
    for (const { mesh, inside, outside } of panes)
      mesh.geometry = view.current && body.visible ? inside : outside;
  });
  useLayoutEffect(
    () => () => {
      for (const { mesh, outside } of panes) mesh.geometry = outside;
    },
    [panes],
  );
  useDispose(panes, (list) => {
    for (const { inside } of list) inside.dispose();
  });
  // Phần khuất giữa chân kính và táp-lô, ngăn nhìn xuyên xuống mặt trong đầu xe.
  return cowl ? (
    <mesh ref={cover} position={[0, cowl[0] - 0.235, cowl[1] - 0.14]}>
      <boxGeometry args={[1.59, 0.46, 0.28]} />
      <meshStandardMaterial color="#28272b" roughness={0.92} />
    </mesh>
  ) : null;
}
