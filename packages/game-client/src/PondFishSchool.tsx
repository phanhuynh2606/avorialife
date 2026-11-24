import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import {
  cameraPosition,
  instanceIndex,
  normalize,
  positionWorld,
  smoothstep,
  texture,
  time,
  uniform,
  uv,
  vec2,
  vec3,
} from "three/tsl";
import * as THREE from "three/webgpu";
import { useDispose } from "./hooks/use-dispose";

const FRAME_COUNT = 8;
const CELL = 128;
const TAU = Math.PI * 2;
export const POND_FISH_LAYER = 1;

interface PondFishSchoolProps {
  count: number;
  night: number;
}

/** Một atlas nhìn từ trên và một batch. Lớp màu trộn sau mặt nước để vẫn thấy cá trong ao đục. */
export function PondFishSchool({ count, night }: PondFishSchoolProps) {
  const darkness = useMemo(() => uniform(0), []);
  darkness.value = night;
  const resources = useMemo(() => {
    const atlas = fishAtlas();
    const geometry = new THREE.PlaneGeometry(0.52, 1).rotateX(-Math.PI / 2);
    const material = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
    });
    const frame = time
      .mul(8)
      .add(instanceIndex.toFloat().mul(2.3))
      .floor()
      .mod(FRAME_COUNT);
    const p = uv();
    const fish = texture(atlas, vec2(p.x.add(frame).div(FRAME_COUNT), p.y));
    const view = normalize(cameraPosition.sub(positionWorld));
    material.colorNode = fish.rgb
      .mul(vec3(0.62, 0.9, 0.83))
      .mul(darkness.mul(-0.62).add(1));
    material.opacityNode = fish.a
      .mul(smoothstep(0.12, 0.75, view.y))
      .mul(darkness.mul(-0.28).add(0.68));
    return { atlas, geometry, material };
  }, [darkness]);
  const { atlas, geometry, material } = resources;
  const school = useMemo(() => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = "pond-fish-school";
    mesh.layers.set(POND_FISH_LAYER);
    mesh.renderOrder = 2;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3.9);
    return mesh;
  }, [count, geometry, material]);
  const pose = useMemo(() => new THREE.Object3D(), []);
  useDispose(resources, () => {
    atlas.dispose();
    geometry.dispose();
    material.dispose();
  });
  useDispose(school, (mesh) => mesh.dispose());

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    for (let i = 0; i < count; i++) {
      const r = 1.5 + (i % 4) * 0.48;
      const speed = (0.22 + (i % 3) * 0.045) * (i % 2 ? -1 : 1);
      const a = i * 2.399963 + t * speed;
      const wiggle = a * 2 + i;
      const dx = speed * (r * Math.cos(a) + 0.28 * Math.cos(wiggle));
      const dz = speed * (-0.86 * r * Math.sin(a) + 0.21 * Math.cos(a + i));
      pose.position.set(
        r * Math.sin(a) + 0.14 * Math.sin(wiggle),
        0.006,
        0.86 * r * Math.cos(a) + 0.21 * Math.sin(a + i),
      );
      pose.rotation.y = Math.atan2(dx, dz);
      pose.scale.setScalar(0.83 + (i % 5) * 0.08);
      pose.updateMatrix();
      school.setMatrixAt(i, pose.matrix);
    }
    school.instanceMatrix.needsUpdate = true;
  });

  return <primitive object={school} dispose={null} />;
}

function fishAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = CELL * FRAME_COUNT;
  canvas.height = CELL;
  const g = canvas.getContext("2d")!;
  const body = g.createLinearGradient(37, 49, 90, 76);
  body.addColorStop(0, "#425e54");
  body.addColorStop(0.47, "#b9cbb4");
  body.addColorStop(0.61, "#cbd1ae");
  body.addColorStop(1, "#526a56");
  for (let frame = 0; frame < FRAME_COUNT; frame++) {
    const tail = Math.sin((frame * TAU) / FRAME_COUNT) * 15;
    g.save();
    g.translate(CELL * frame, 0);
    g.fillStyle = "#65745d";
    g.beginPath();
    g.moveTo(63, 40);
    g.quadraticCurveTo(61 + tail * 0.58, 27, 42 + tail, 11);
    g.quadraticCurveTo(55 + tail, 9, 64 + tail, 21);
    g.quadraticCurveTo(71 + tail, 12, 85 + tail, 11);
    g.quadraticCurveTo(74 + tail * 0.48, 28, 67, 42);
    g.fill();

    g.fillStyle = "#78826a";
    for (const direction of [-1, 1]) {
      g.save();
      g.translate(64, 0);
      g.scale(direction, 1);
      g.beginPath();
      g.moveTo(11, 80);
      g.quadraticCurveTo(20, 64, 39, 51);
      g.quadraticCurveTo(42, 60, 21, 84);
      g.fill();
      g.restore();
    }

    g.beginPath();
    g.moveTo(64 + tail * 0.42, 30);
    g.bezierCurveTo(57, 40, 43, 51, 44, 77);
    g.bezierCurveTo(45, 100, 53, 113, 64, 114);
    g.bezierCurveTo(77, 113, 83, 99, 84, 77);
    g.bezierCurveTo(85, 54, 71, 41, 64 + tail * 0.42, 30);
    g.fillStyle = body;
    g.fill();

    g.save();
    g.clip();
    g.strokeStyle = "#dbe2bc66";
    g.lineWidth = 1.4;
    for (let y = 49; y < 95; y += 8) {
      g.beginPath();
      g.moveTo(42, y + 2);
      g.quadraticCurveTo(64, y - 8, 86, y + 2);
      g.stroke();
    }
    g.restore();
    g.fillStyle = "#2b3731";
    for (const x of [53, 75]) {
      g.beginPath();
      g.ellipse(x, 99, 2.6, 3.5, 0, 0, TAU);
      g.fill();
    }
    g.restore();
  }
  const atlas = new THREE.CanvasTexture(canvas);
  atlas.colorSpace = THREE.SRGBColorSpace;
  return atlas;
}
