import {
  createContext,
  useContext,
  useMemo,
  useRef,
  type RefObject,
} from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as T from "three/webgpu";
import { RIM_COLORS, type VehiclePaint } from "@avoria/game-config";
import { playBackfire } from "../audio/sfx";

export const VehicleEffects = createContext(true);
export const RIMS_URL = "/models/vehicles/rims.glb";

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
  const style = customization?.rimStyle ?? 0;
  const rim = nodes["rim" + style];
  const caliper = nodes.caliper;
  const exhaust = nodes.exhaust;
  const hubs = useMemo(() => {
    root.updateWorldMatrix(true, true);
    return wheels.map((wheel) => hub(wheel, root, radius));
  }, [root, wheels, radius]);
  const matrix = useMemo(() => new T.Matrix4(), []);
  const spin = useMemo(() => new T.Matrix4(), []);
  const flash = useRef({ gas: false, speed: 0, left: 0 });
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
    if (!flame.current) return;
    const state = flash.current;
    const speed = speedRef.current;
    // Remote snapshots carry velocity only. Approximate lift-off from the first deceleration.
    const gas = throttleRef ? throttleRef.current > 0 : speed >= state.speed;
    if (state.gas && !gas && speed > maxSpeed * 0.7) {
      state.left = 0.13;
      // Chỉ xe mình có throttleRef mới phát tiếng: âm thanh không theo vị trí, xe người khác sẽ ồn khắp phố.
      if (throttleRef) playBackfire();
    } else state.left = Math.max(0, state.left - dt);
    state.gas = gas;
    state.speed = speed;
    flame.current.visible = state.left > 0;
    flame.current.scale.z = state.left / 0.13;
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
      {(upgrades?.engine ?? 0) >= 3 && exhaust instanceof T.Mesh && (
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
              {[-mount[0], mount[0]].map((x) => (
                <mesh
                  key={x}
                  position={[x, 0, -0.15]}
                  rotation-x={-Math.PI / 2}
                >
                  <coneGeometry args={[0.056, 0.3, 9, 1, true]} />
                  <meshBasicMaterial color="#ff9329" toneMapped={false} />
                </mesh>
              ))}
            </group>
          )}
        </group>
      )}
    </>
  );
}
