// Khung cảnh dùng chung cho game và bản thử (ADR-046): ánh sáng theo giờ, mức đồ họa, trời, sân vườn, nhà tạm, hậu kỳ TSL.
// shortcut: nhà/cây khế là khối tạm, thay bằng .glb khi có asset (task 18).
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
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
  Cao: { dpr: [1, 2], shadow: 2048, ao: true, grade: true },
};

/** Nhà ông nội tạm: tường vôi vàng, mái ngói đỏ, cửa gỗ (kiểu nhà quê Bắc Bộ). */
export function House() {
  return (
    <group position={[-7, 0, -5]}>
      <mesh position={[0, 1.4, 0]} castShadow receiveShadow>
        <boxGeometry args={[6, 2.8, 4]} />
        <meshStandardMaterial color="#f1d99a" roughness={0.9} />
      </mesh>
      <mesh position={[0, 3.6, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[1.6, 1.6, 6.6, 3]} />
        <meshStandardMaterial color="#b5523b" roughness={0.8} />
      </mesh>
      <mesh position={[0, 1, 2.01]}>
        <planeGeometry args={[1.1, 2]} />
        <meshStandardMaterial color="#7a4a2a" />
      </mesh>
      {[-1.9, 1.9].map((x) => (
        <mesh key={x} position={[x, 1.5, 2.01]}>
          <planeGeometry args={[0.9, 0.8]} />
          <meshStandardMaterial color="#5f7f8f" />
        </mesh>
      ))}
    </group>
  );
}

export function StarfruitTree() {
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
    <group position={[-8, 0, 3]}>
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

export function Yard() {
  const posts = useMemo(() => {
    const out: [number, number][] = [];
    for (let x = -12; x <= 12; x += 1.5) out.push([x, -10], [x, 10]);
    for (let z = -8.5; z <= 8.5; z += 1.5) out.push([-12, z], [12, z]);
    return out.filter(([x, z]) => !(z === 10 && Math.abs(x) < 1.6)); // chừa cổng ra phố
  }, []);
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    posts.forEach(([x, z], i) => {
      o.position.set(x, 0.5, z);
      o.updateMatrix();
      ref.current!.setMatrixAt(i, o.matrix);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
  }, [posts]);
  const hills: [number, number, number][] = [
    [-40, -55, 22],
    [10, -65, 28],
    [50, -45, 18],
  ];
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <circleGeometry args={[90, 48]} />
        <meshStandardMaterial color="#8db85a" roughness={1} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.005, 0]} receiveShadow>
        <planeGeometry args={[24, 20]} />
        <meshStandardMaterial color="#9cc566" roughness={1} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[-2, 0.01, 6]} receiveShadow>
        <planeGeometry args={[1.4, 9]} />
        <meshStandardMaterial color="#b08a5a" roughness={1} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[8, 0.02, -5]}>
        <circleGeometry args={[2.6, 32]} />
        <meshStandardMaterial
          color="#5f9fb5"
          roughness={0.15}
          metalness={0.1}
        />
      </mesh>
      <instancedMesh
        ref={ref}
        args={[undefined, undefined, posts.length]}
        castShadow
      >
        <cylinderGeometry args={[0.05, 0.06, 1, 6]} />
        <meshStandardMaterial color="#c9b27a" roughness={0.9} />
      </instancedMesh>
      {/* Đồi xa: chỉ để nhìn */}
      {hills.map(([x, z, r], i) => (
        <mesh key={i} position={[x, -r * 0.6, z]} scale={[1, 0.45, 1]}>
          <sphereGeometry args={[r, 24, 12]} />
          <meshStandardMaterial color="#7aa45a" roughness={1} />
        </mesh>
      ))}
    </>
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
      const aoPass = ao(
        pre.getTextureNode("depth"),
        pre.getTextureNode(),
        camera,
      );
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
