import {
  createContext,
  useContext,
  useMemo,
  useRef,
  type RefObject,
} from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { color, float, mix, uv } from "three/tsl";
import * as T from "three/webgpu";
import { RIM_COLORS, type VehiclePaint } from "@avoria/game-config";
import { playBackfire } from "../audio/sfx";
import { useDispose } from "../hooks/use-dispose";
import { brakeHeat } from "./brake-heat";

export const VehicleEffects = createContext(true);
export const RIMS_URL = "/models/vehicles/rims.glb";

// Dùng chung cho mọi xe vì màu lửa không phụ thuộc xe. Nón lửa có uv.y = 0 ở miệng pô và 1 ở đầu lửa.
const flameCore = new T.MeshBasicNodeMaterial({ toneMapped: false });
flameCore.colorNode = mix(
  color("#6fb6ff"),
  color("#ff9329"),
  uv().y.smoothstep(0.2, 0.8),
);

export interface CarDetailProps {
  upgrades?: { engine?: number; brakes?: number };
  throttleRef?: RefObject<number>;
}

interface CarDetailsProps extends CarDetailProps {
  customization?: VehiclePaint;
  wheels: T.Object3D[];
  root: T.Object3D;
  radius: number;
  mount: readonly [number, number, number];
  speedRef: RefObject<number>;
  maxSpeed: number;
}

// A wheel may be a mesh, a scaled group or a child of steer_f_*.
function hub(wheel: T.Object3D, root: T.Object3D, radius: number) {
  const inverse = new T.Matrix4().copy(wheel.matrixWorld).invert();
  const bounds = new T.Box3();
  const matrix = new T.Matrix4();
  wheel.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    const geometry = node.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    matrix.multiplyMatrices(inverse, node.matrixWorld);
    bounds.union(geometry.boundingBox.clone().applyMatrix4(matrix));
  });
  const center = root.worldToLocal(wheel.getWorldPosition(new T.Vector3()));
  const side = Math.sign(center.x);
  const face = side > 0 ? bounds.max.x : bounds.min.x;
  const offset = new T.Matrix4().makeRotationY(side > 0 ? 0 : Math.PI);
  offset.scale(new T.Vector3(radius, radius, radius));
  offset.setPosition(face, 0, 0);
  return { wheel, center, offset, front: center.z > 0 };
}

export function CarDetails({
  wheels,
  root,
  radius,
  mount,
  speedRef,
  throttleRef,
  maxSpeed,
  customization,
  upgrades,
}: CarDetailsProps) {
  const { nodes } = useGLTF(RIMS_URL);
  const effects = useContext(VehicleEffects);
  const rims = useRef<T.InstancedMesh>(null);
  const brakes = useRef<T.InstancedMesh>(null);
  const flame = useRef<T.Group>(null);
  const jet = useRef<T.Group>(null);
  const style = customization?.rimStyle ?? 0;
  const rim = nodes["rim" + style];
  const caliper = nodes.caliper;
  const exhaust = nodes.exhaust;
  const tuned = (upgrades?.engine ?? 0) >= 3;
  // Vật liệu đốm sáng riêng mỗi xe vì độ mờ đổi theo từng lần nhả ga của xe đó.
  const glow = useMemo(() => {
    if (!effects || !tuned) return null;
    const material = new T.MeshBasicNodeMaterial({
      transparent: true,
      opacity: 0,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const across = uv().mul(2).sub(1);
    // Chấm tròn mờ: sáng nhất ở tâm quad, tắt hẳn tại mép trong.
    material.colorNode = float(1)
      .sub(across.dot(across))
      .max(0)
      .pow(1.5)
      .mul(color("#ffc894"))
      .mul(0.4);
    return material;
  }, [effects, tuned]);
  useDispose(glow, (material) => material?.dispose());
  const hubs = useMemo(() => {
    root.updateWorldMatrix(true, true);
    return wheels.map((wheel) => hub(wheel, root, radius));
  }, [root, wheels, radius]);
  const matrix = useMemo(() => new T.Matrix4(), []);
  const spin = useMemo(() => new T.Matrix4(), []);
  const flash = useRef({ gas: false, speed: 0, left: 0, heat: 0 });
  useFrame((_, dt) => {
    if (rims.current || brakes.current) {
      hubs.forEach(({ wheel, center, offset, front }, i) => {
        const angle = front
          ? (wheel.parent?.name.startsWith("steer_f_") ? wheel.parent : wheel)
              .rotation.y
          : 0;
        matrix.makeRotationY(angle).setPosition(center);
        if (brakes.current)
          brakes.current.setMatrixAt(i, spin.multiplyMatrices(matrix, offset));
        if (rims.current)
          rims.current.setMatrixAt(
            i,
            matrix
              .multiply(spin.makeRotationX(wheel.rotation.x))
              .multiply(offset),
          );
      });
      if (rims.current) rims.current.instanceMatrix.needsUpdate = true;
      if (brakes.current) brakes.current.instanceMatrix.needsUpdate = true;
    }
    const state = flash.current;
    const speed = speedRef.current;
    const caliper = brakes.current?.material as T.MeshStandardMaterial | undefined;
    if (!effects) {
      // Mức Thấp không mô phỏng nhiệt: kẹp phanh đang nóng trả về độ sáng mặc định rồi dừng.
      if (state.heat) {
        state.heat = 0;
        if (caliper) caliper.emissiveIntensity = 1;
      }
      return;
    }
    if (flame.current) {
      // Remote snapshots carry velocity only. Approximate lift-off from the first deceleration.
      const gas = throttleRef ? throttleRef.current > 0 : speed >= state.speed;
      if (state.gas && !gas && speed > maxSpeed * 0.7) {
        state.left = 0.13;
        // Chỉ xe mình có throttleRef mới phát tiếng: âm thanh không theo vị trí, xe người khác sẽ ồn khắp phố.
        if (throttleRef) playBackfire();
      } else state.left = Math.max(0, state.left - dt);
      state.gas = gas;
      flame.current.visible = state.left > 0;
      if (jet.current) jet.current.scale.z = state.left / 0.13;
      if (glow) glow.opacity = state.left / 0.13;
    }
    if (caliper) {
      state.heat = brakeHeat(state.heat, speed, state.speed, maxSpeed, dt);
      caliper.emissiveIntensity = 1 + 3 * state.heat;
    }
    state.speed = speed;
  });
  return (
    <>
      {rim instanceof T.Mesh && (
        <instancedMesh
          name="custom-rims"
          ref={rims}
          args={[rim.geometry, undefined, wheels.length]}
        >
          <meshStandardMaterial
            vertexColors
            color={RIM_COLORS[customization?.rim ?? 0] || "#daefff"}
            metalness={customization?.rim ? 0.53 : 0.3}
            roughness={0.27}
          />
        </instancedMesh>
      )}
      {(upgrades?.brakes ?? 0) >= 3 && caliper instanceof T.Mesh && (
        <instancedMesh
          name="red-calipers"
          ref={brakes}
          args={[caliper.geometry, undefined, wheels.length]}
        >
          <meshStandardMaterial color="#ff2418" emissive="#700500" />
        </instancedMesh>
      )}
      {tuned && exhaust instanceof T.Mesh && (
        <group position={[0, mount[1] - root.position.y, mount[2]]}>
          {[-mount[0], mount[0]].map((x) => (
            <mesh
              key={x}
              name="sport-exhaust"
              position-x={x}
              geometry={exhaust.geometry}
              rotation-y={Math.PI / 2}
              scale={0.069}
            >
              <meshStandardMaterial
                vertexColors
                metalness={0.62}
                roughness={0.16}
              />
            </mesh>
          ))}
          {effects && (
            <group ref={flame} name="overrun" visible={false}>
              <group ref={jet}>
                {[-mount[0], mount[0]].map((x) => (
                  <mesh
                    key={x}
                    position={[x, 0, -0.15]}
                    rotation-x={-Math.PI / 2}
                  >
                    <coneGeometry args={[0.056, 0.3, 9, 1, true]} />
                    <primitive attach="material" object={flameCore} />
                  </mesh>
                ))}
              </group>
              {glow && (
                // Nằm sát mặt đường (y = 0 của xe), nâng 0,02 m kèm polygonOffset để không nhấp nháy z-fight.
                <mesh
                  position={[0, root.position.y - mount[1] + 0.02, -0.3]}
                  rotation-x={-Math.PI / 2}
                  material={glow}
                >
                  <planeGeometry args={[mount[0] * 2 + 0.4, 0.9]} />
                </mesh>
              )}
            </group>
          )}
        </group>
      )}
    </>
  );
}
