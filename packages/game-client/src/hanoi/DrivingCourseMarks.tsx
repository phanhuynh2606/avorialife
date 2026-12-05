import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Object3D, Color, type InstancedMesh } from "three/webgpu";
import type { GameBridge, GameCommand } from "../bridge";
import { citySurfaceHeight } from "../city-surface";

interface DrivingCourseMarksProps {
  bridge: GameBridge;
}

export function DrivingCourseMarks({ bridge }: DrivingCourseMarksProps) {
  const [marks, setMarks] =
    useState<Extract<GameCommand, { type: "drivingCourse" }>>();
  const lines = useRef<InstancedMesh>(null);
  const cones = useRef<InstancedMesh>(null);
  useEffect(
    () =>
      bridge.onCommand((command) => {
        if (command.type === "drivingCourse") setMarks(command);
      }),
    [bridge],
  );

  useLayoutEffect(() => {
    if (!marks?.course || !lines.current || !cones.current) return;
    const { checkpoint, course } = marks;
    const lineMesh = lines.current;
    const coneMesh = cones.current;
    const transform = new Object3D();
    const color = new Color();
    const line = (
      slot: number,
      x: number,
      z: number,
      yaw: number,
      length: number,
      shade: string,
    ) => {
      transform.position.set(x, citySurfaceHeight(x, z) + 0.035, z);
      transform.rotation.y = yaw;
      transform.scale.set(1, 1, length);
      transform.updateMatrix();
      lineMesh.setMatrixAt(slot, transform.matrix);
      lineMesh.setColorAt(slot, color.set(shade));
    };
    for (let i = 1; i < course.checkpoints.length; i++) {
      const target = course.checkpoints[i]!;
      const from = course.checkpoints[i - 1]!;
      const dx = target.x - from.x;
      const dz = target.y - from.y;
      const length = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx, dz);
      const x = (from.x + target.x) / 2;
      const z = (from.y + target.y) / 2;
      const next = i === checkpoint;
      const index = i - 1;
      line(
        index * 3,
        x,
        z,
        yaw,
        Math.min(length * 0.65, 3),
        next ? "#ffce55" : "#fff1ca",
      );
      for (let side = 0; side < 2; side++) {
        const offset = ((side ? 1 : -1) * course.laneRadiusM) / length;
        const nx = offset * dz;
        const nz = -offset * dx;
        const cx = target.x + nx;
        const cz = target.y + nz;
        line(index * 3 + 1 + side, x + nx, z + nz, yaw, length, "#eaad71");
        transform.position.set(cx, citySurfaceHeight(cx, cz) + 0.27, cz);
        transform.rotation.y = 0;
        transform.scale.setScalar(1);
        transform.updateMatrix();
        coneMesh.setMatrixAt(index * 2 + side, transform.matrix);
        coneMesh.setColorAt(
          index * 2 + side,
          color.set(next ? "#ffdf49" : "#db762d"),
        );
      }
    }
    for (const mesh of [lineMesh, coneMesh]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [marks]);

  if (!marks?.course) return null;
  const { checkpoint, course } = marks;
  const current = course.checkpoints[checkpoint];
  const segments = course.checkpoints.length - 1;
  return (
    <group>
      <instancedMesh ref={lines} args={[undefined, undefined, segments * 3]}>
        <boxGeometry args={[0.11, 0.025, 1]} />
        <meshBasicMaterial />
      </instancedMesh>
      <instancedMesh ref={cones} args={[undefined, undefined, segments * 2]}>
        <coneGeometry args={[0.21, 0.54, 6]} />
        <meshBasicMaterial />
      </instancedMesh>
      {current && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[
            current.x,
            citySurfaceHeight(current.x, current.y) + 0.062,
            current.y,
          ]}
        >
          <ringGeometry
            args={[
              Math.max(0, course.checkpointRadiusM - 0.14),
              course.checkpointRadiusM,
              32,
            ]}
          />
          <meshBasicMaterial color="#ffe150" />
        </mesh>
      )}
    </group>
  );
}
