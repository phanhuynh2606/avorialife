// Khung cảnh dùng chung cho game và bản thử (ADR-046): ánh sáng theo giờ, mức đồ họa, trời, sân vườn, nhà tạm, hậu kỳ TSL.
// shortcut: nhà/cây khế là khối tạm, thay bằng .glb khi có asset (task 18).
import { useEffect, useMemo } from "react";
import * as THREE from "three/webgpu";
import {
  builtinAOContext,
  float,
  length,
  mrt,
  normalView,
  pass,
  saturation,
  screenUV,
  smoothstep,
} from "three/tsl";
import { ao } from "three/addons/tsl/display/GTAONode.js";
import { SkyMesh } from "three/addons/objects/SkyMesh.js";
import { useFrame, useThree } from "@react-three/fiber";

export type Light = {
  sun: [number, number, number];
  color: string;
  intensity: number;
  hemi: number;
  fog: string;
};

/** Ánh sáng theo giờ game (5h–19h): mặt trời mọc hướng đông (+x), lặn hướng tây; sát chân trời thì nắng cam, sương ấm. */
export function lightAt(hour: number): Light {
  const a = ((hour - 6) / 12) * Math.PI;
  const up = Math.max(Math.sin(a), 0.05);
  const warm = new THREE.Color("#ffb070").lerp(
    new THREE.Color("#fff6e8"),
    Math.min(up * 1.6, 1),
  );
  const fog = new THREE.Color("#f0c9a8").lerp(
    new THREE.Color("#d8ecf7"),
    Math.min(up * 1.8, 1),
  );
  return {
    sun: [Math.cos(a) * 30, up * 30, 10],
    color: `#${warm.getHexString()}`,
    intensity: 0.6 + up * 2.4,
    hemi: 0.35 + up * 0.75,
    fog: `#${fog.getHexString()}`,
  };
}
export const vnHour = () =>
  (new Date().getUTCHours() + 7 + new Date().getUTCMinutes() / 60) % 24;

// Mức đồ họa: cùng code, chỉ bật/tắt bóng, AO, chỉnh màu và độ phân giải
export type Quality = "Thấp" | "Trung" | "Cao";
export const QUALITY: Record<
  Quality,
  {
    dpr: number | [number, number];
    shadow: number;
    ao: boolean;
    grade: boolean;
  }
> = {
  Thấp: { dpr: 1, shadow: 0, ao: false, grade: false },
  Trung: { dpr: [1, 1.5], shadow: 1024, ao: false, grade: true },
  Cao: { dpr: [1, 1.75], shadow: 2048, ao: true, grade: true },
};

export function StarfruitTree({ position, scale = 1 }: { position?: [number, number, number]; scale?: number }) {
  const leaves: [number, number, number, number][] = [
    [0, 2.4, 0, 1.3],
    [0.8, 2.1, 0.3, 0.9],
    [-0.7, 2.2, -0.2, 1],
    [0.1, 3.1, 0.2, 0.9],
  ];
  const fruits: [number, number, number][] = [
    [0.9, 1.6, 0.8],
    [-0.6, 1.7, 0.9],
    [0.3, 1.5, -1],
  ];
  return (
    <group position={position ?? [-8, 0, 3]} scale={scale}>
      <mesh position={[0, 1, 0]} castShadow>
        <cylinderGeometry args={[0.15, 0.22, 2, 8]} />
        <meshStandardMaterial color="#7a5636" roughness={1} />
      </mesh>
      {leaves.map(([x, y, z, r], i) => (
        <mesh key={i} position={[x, y, z]} castShadow>
          <icosahedronGeometry args={[r, 1]} />
          <meshStandardMaterial color="#6fa34a" roughness={0.9} flatShading />
        </mesh>
      ))}
      {fruits.map(([x, y, z], i) => (
        <mesh key={i} position={[x, y, z]}>
          <sphereGeometry args={[0.12, 6, 5]} />
          <meshStandardMaterial color="#e8c63a" />
        </mesh>
      ))}
    </group>
  );
}

export function Sky({ sun }: { sun: [number, number, number] }) {
  const sky = useMemo(() => {
    const s = new SkyMesh();
    s.scale.setScalar(900);
    s.turbidity.value = 4;
    s.rayleigh.value = 1.2;
    return s;
  }, []);
  useEffect(() => {
    sky.sunPosition.value.set(...sun).normalize();
  }, [sky, sun]);
  return <primitive object={sky} />;
}

/** Hậu kỳ bằng TSL: AO (mức Cao), tăng nhẹ bão hòa và viền tối (mức Trung trở lên). */
export function Post({ aoOn, grade }: { aoOn: boolean; grade: boolean }) {
  const { gl, scene, camera } = useThree();
  const pipeline = useMemo(() => {
    const p = new THREE.RenderPipeline(gl as unknown as THREE.WebGPURenderer);
    const scenePass = pass(scene, camera);
    if (aoOn) {
      const pre = pass(scene, camera, { samples: 0 }); // ao() không đọc được depth đa mẫu
      pre.setMRT(mrt({ output: normalView }));
      // AO là bóng mờ nên nửa độ phân giải nhìn như nhau mà rẻ ~4 lần; full-res ở dpr 2 làm WebGPU rớt còn ~14 FPS
      pre.setResolutionScale(0.5);
      const aoPass = ao(
        pre.getTextureNode("depth"),
        pre.getTextureNode(),
        camera,
      );
      aoPass.resolutionScale = 0.5;
      scenePass.contextNode = builtinAOContext(
        aoPass.getTextureNode().sample(screenUV).r,
      );
    }
    const color = scenePass.getTextureNode("output");
    const vignette = float(1).sub(
      smoothstep(0.35, 0.9, length(screenUV.sub(0.5))).mul(0.35),
    );
    p.outputNode = grade ? saturation(color, 1.12).mul(vignette) : color;
    return p;
  }, [gl, scene, camera, aoOn, grade]);
  useEffect(() => () => pipeline.dispose(), [pipeline]);
  useFrame(() => pipeline.render(), 1); // ưu tiên 1: tự vẽ thay Canvas
  return null;
}
