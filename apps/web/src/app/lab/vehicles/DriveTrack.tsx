import { useMemo, useEffect } from "react";
import { useFrame } from "@react-three/fiber";
import type { RefObject } from "react";
import * as T from "three/webgpu";

export function Track() {
  return (
    <>
      <fog attach="fog" args={["#d3e8e4", 50, 155]} />
      <mesh rotation-x={-Math.PI / 2}>
        <planeGeometry args={[440, 440]} />
        <meshStandardMaterial color="#88af79" />
      </mesh>
      {(
        [
          [39, 57, "#555e69"],
          [39.4, 39.65, "#fff4cd"],
          [56.4, 56.65, "#fff4cd"],
        ] as const
      ).map(([a, b, color], i) => (
        <mesh key={i} rotation-x={-Math.PI / 2} position-y={0.01 + i * 0.005}>
          <ringGeometry args={[a, b, 192]} />
          <meshStandardMaterial color={color} />
        </mesh>
      ))}
      <CircuitDetails />
    </>
  );
}

function CircuitDetails() {
  const { dashes, curbs, hills, trees, trunks } = useMemo(() => {
    const material = new T.MeshStandardMaterial();
    const box = new T.BoxGeometry();
    const dashes = new T.InstancedMesh(box, material, 64);
    const curbs = new T.InstancedMesh(box, material, 128);
    const hills = new T.InstancedMesh(
      new T.IcosahedronGeometry(1),
      material,
      64,
    );
    const trees = new T.InstancedMesh(
      new T.DodecahedronGeometry(1),
      material,
      96,
    );
    const trunks = new T.InstancedMesh(box, material, 96);
    const dummy = new T.Object3D();
    function place(
      mesh: T.InstancedMesh,
      i: number,
      t: number,
      r: number,
      y: number,
      xs: number,
      ys: number,
      zs: number,
      color: string,
    ) {
      dummy.position.set(Math.cos(t) * r, y, -Math.sin(t) * r);
      dummy.rotation.y = t;
      dummy.scale.set(xs, ys, zs);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, new T.Color(color));
    }
    for (let i = 0; i < 64; i++) {
      const t = (i * Math.PI) / 32;
      place(dashes, i, t, 48, 0.024, 0.15, 0.012, 2.3, "#ffda74");
      for (const j of [0, 1])
        place(
          curbs,
          i + 64 * j,
          t,
          j ? 56.9 : 39.1,
          0.023,
          0.48,
          0.036,
          j ? 5.58 : 3.83,
          i % 2 ? "#fff6df" : "#cc5035",
        );
      place(
        hills,
        i,
        t,
        109,
        0,
        21,
        14 + Math.sin(i * 7) * 8,
        17,
        i % 2 ? "#537b85" : "#6c938c",
      );
    }
    for (let i = 0; i < 96; i++) {
      const t = (i * Math.PI) / 48,
        r = 91 + Math.sin(i * 53) * 5,
        h = 2.6 + Math.cos(i * 17);
      place(trunks, i, t, r, 1.5, 0.54, 3, 0.54, "#704b38");
      place(
        trees,
        i,
        t,
        r,
        3 + h * 0.6,
        2.4,
        h,
        2.5,
        i % 3 ? "#438564" : "#82a550",
      );
    }
    return { dashes, curbs, hills, trees, trunks };
  }, []);
  useEffect(
    () => () => {
      for (const m of [dashes, curbs, hills, trees, trunks]) {
        m.dispose();
        m.geometry.dispose();
      }
      dashes.material.dispose();
    },
    [dashes, curbs, hills, trees, trunks],
  );
  return (
    <>
      {[dashes, curbs, hills, trees, trunks].map((mesh) => (
        <primitive key={mesh.uuid} object={mesh} />
      ))}
    </>
  );
}

// Two rear contact patches, bounded to 128 pairs of strips per reset.
export function SkidMarks({
  car,
  active,
}: {
  car: RefObject<T.Group | null>;
  active: RefObject<boolean>;
}) {
  const marks = useMemo(() => {
    const mesh = new T.InstancedMesh(
      new T.PlaneGeometry(0.19, 1),
      new T.MeshBasicMaterial({
        color: "#292c34",
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
      256,
    );
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    return {
      mesh,
      last: [new T.Vector3(), new T.Vector3()],
      point: new T.Vector3(),
      part: new T.Object3D(),
      drawing: false,
      index: 0,
    };
  }, []);
  useEffect(
    () => () => {
      marks.mesh.dispose();
      marks.mesh.geometry.dispose();
      marks.mesh.material.dispose();
    },
    [marks],
  );
  useFrame(() => {
    if (!active.current || !car.current) {
      marks.drawing = false;
      return;
    }
    const { point, part, mesh } = marks;
    for (let i = 0; i < 2; i++) {
      const last = marks.last[i]!;
      point
        .set(i === 0 ? -0.885 : 0.885, 0.045, 1.453)
        .applyQuaternion(car.current.quaternion)
        .add(car.current.position);
      if (!marks.drawing) {
        last.copy(point);
        continue;
      }
      const distance = last.distanceTo(point);
      if (distance < 0.18) continue;
      part.position.lerpVectors(last, point, 0.5);
      part.rotation.set(
        -Math.PI / 2,
        Math.atan2(point.x - last.x, point.z - last.z),
        0,
        "YXZ",
      );
      part.scale.y = distance + 0.015;
      part.updateMatrix();
      mesh.setMatrixAt(marks.index, part.matrix);
      mesh.count = Math.min(256, mesh.count + 1);
      marks.index = (marks.index + 1) % 256;
      mesh.instanceMatrix.needsUpdate = true;
      last.copy(point);
    }
    marks.drawing = true;
  });
  return <primitive object={marks.mesh} />;
}
