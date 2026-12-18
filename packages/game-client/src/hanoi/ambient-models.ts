import * as THREE from "three/webgpu";
import { attribute, cos, positionLocal, sin, vec3 } from "three/tsl";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import { AmbientMaterial, animateWheels } from "./ambient-wheels";

const TIRE = "#283039";
const GLASS = "#476371";
const LIGHT = "#fff4cb";
const PAINT = "#dbdce0";
const SKIN = "#d9a17b";
const CLOTH = "#475267";

export type AmbientKind = "car" | "motorbike" | "walker";
export const AMBIENT_COLORS = [
  "#fff5e1",
  "#f1a99c",
  "#a1c9ed",
  "#a6c3ad",
  "#dad0bb",
  "#e9e8ec",
].map((c) => new THREE.Color(c));

export function createAmbientMesh(
  kind: AmbientKind,
  count: number,
  rider?: "bicycle" | "ebike",
) {
  const parts: THREE.BufferGeometry[] = [];
  function part(
    geometry: THREE.BufferGeometry,
    color: string,
    jointY = 0,
    jointZ = 0,
    swing = 0,
    jointX = 0,
  ) {
    const size = geometry.getAttribute("position").count;
    const c = new THREE.Color(color);
    const colors = new Float32Array(size * 3);
    const joints = new Float32Array(size * 4);
    for (let i = 0; i < size; i++) {
      c.toArray(colors, i * 3);
      joints.set([jointY, jointZ, swing, jointX], i * 4);
    }
    geometry.deleteAttribute("uv");
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute("ambientJoint", new THREE.BufferAttribute(joints, 4));
    parts.push(geometry);
  }
  function box(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: string,
    joint = 0,
    swing = 0,
  ) {
    part(
      new THREE.BoxGeometry(w, h, d).translate(x, y, z),
      color,
      joint,
      0,
      swing,
    );
  }
  function wheel(x: number, z: number, r: number, width: number) {
    const cylinder = (radius: number, thickness: number) =>
      new THREE.CylinderGeometry(radius, radius, thickness, 8)
        .rotateZ(Math.PI / 2)
        .translate(x, r, z);
    part(cylinder(r, width), TIRE, r, z, 1 / r, x);
    part(cylinder(r * 0.52, width + 0.015), "#b7bac0", r, z, 1 / r, x);
  }

  if (kind === "car") {
    box(1.62, 0.52, 3.7, 0, 0.54, 0, PAINT);
    box(1.36, 0.47, 1.85, 0, 1.02, -0.2, GLASS);
    box(1.4, 0.09, 1.88, 0, 1.28, -0.2, PAINT);
    for (const side of [-1, 1]) {
      wheel(side * 0.75, 1.14, 0.29, 0.2);
      wheel(side * 0.75, -1.14, 0.29, 0.2);
      box(0.37, 0.14, 0.05, side * 0.52, 0.63, 1.85, LIGHT);
      box(0.31, 0.13, 0.05, side * 0.54, 0.63, -1.85, "#ff523f");
    }
  } else if (kind === "motorbike") {
    if (!rider) {
      wheel(0, 0.63, 0.24, 0.1);
      wheel(0, -0.62, 0.24, 0.12);
      box(0.37, 0.31, 1.2, 0, 0.46, -0.1, PAINT);
      box(0.31, 0.56, 0.28, 0, 0.64, 0.53, PAINT);
      box(0.18, 0.12, 0.05, 0, 0.83, 0.68, LIGHT);
      box(0.34, 0.11, 0.54, 0, 0.68, -0.34, TIRE);
      box(0.53, 0.07, 0.07, 0, 0.98, 0.5, TIRE);
    }
    box(0.39, 0.48, 0.29, 0, 1.05, -0.23, CLOTH);
    part(
      new THREE.SphereGeometry(0.15, 8, 6).translate(0, 1.44, -0.12),
      "#e4d6b1",
    );
    box(0.23, 0.08, 0.12, 0, 1.45, 0, GLASS);
    for (const side of [-1, 1]) {
      box(0.14, 0.35, 0.2, side * 0.18, 0.55, 0.02, CLOTH);
      if (rider) {
        box(0.14, 0.12, 0.42, side * 0.14, 0.77, -0.11, CLOTH);
        // Hands reach the GLB grips after the saddle offset is applied by ambient-vehicles.
        const grip =
          rider === "bicycle" ? [0.185, 0.831, 0.165] : [0.277, 0.948, 0.293];
        const shoulder = new THREE.Vector3(side * 0.2, 1.2, -0.23);
        const elbow = new THREE.Vector3(side * 0.24, 1.02, 0.02);
        const hand = new THREE.Vector3(side * grip[0]!, grip[1]!, grip[2]!);
        for (const [a, b] of [
          [shoulder, elbow],
          [elbow, hand],
        ] as const) {
          part(
            new THREE.BoxGeometry(0.11, 0.11, a.distanceTo(b))
              .lookAt(b.clone().sub(a))
              .translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2),
            CLOTH,
          );
        }
      } else {
        part(
          new THREE.BoxGeometry(0.11, 0.12, 0.65)
            .rotateX(0.35)
            .translate(side * 0.22, 1.07, 0.15),
          CLOTH,
        );
      }
    }
  } else {
    box(0.39, 0.58, 0.23, 0, 1.11, 0, PAINT);
    part(new THREE.SphereGeometry(0.145, 8, 6).translate(0, 1.54, 0), SKIN);
    box(0.25, 0.1, 0.24, 0, 1.65, -0.025, TIRE);
    for (const side of [-1, 1]) {
      box(0.145, 0.72, 0.16, side * 0.105, 0.42, 0, CLOTH, 0.82, side);
      box(0.16, 0.09, 0.25, side * 0.105, 0.055, 0.045, TIRE, 0.82, side);
      box(0.1, 0.49, 0.12, side * 0.25, 1.04, 0, PAINT, 1.28, -side);
    }
  }

  const geometry = mergeGeometries(parts)!;
  parts.forEach((piece) => piece.dispose());
  const motion = new THREE.InstancedBufferAttribute(
    new Float32Array(count * 3),
    3,
  ).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("ambientMotion", motion);
  const material = new AmbientMaterial({
    vertexColors: true,
    roughness: 0.85,
  });
  if (kind !== "walker") animateWheels(material);
  else {
    const traveled = attribute<"vec3">("ambientMotion", "vec3").x;
    const joint = attribute<"vec4">("ambientJoint", "vec4");
    const swing = sin(traveled.mul(5.7)).mul(0.54);
    const angle = joint.z.mul(swing);
    const y = positionLocal.y.sub(joint.x);
    const z = positionLocal.z.sub(joint.y);
    material.localPosition = vec3(
      positionLocal.x,
      y
        .mul(cos(angle))
        .sub(z.mul(sin(angle)))
        .add(joint.x),
      y
        .mul(sin(angle))
        .add(z.mul(cos(angle)))
        .add(joint.y),
    );
  }
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.name = `hanoi-ambient-${kind}`;
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.setColorAt(0, AMBIENT_COLORS[0]!);
  mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
  return { mesh, motion, geometry, material, paint: undefined, capacity: count, textured: false };
}
