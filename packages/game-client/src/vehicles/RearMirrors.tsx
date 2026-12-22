import { useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef, type RefObject } from "react";
import * as T from "three/webgpu";
import type { VehicleCode } from "@avoria/game-config";
import type { CabinStyle } from "./DriverCabin";
import { useDispose } from "../hooks/use-dispose";
import { precompile, scenePassTarget } from "../hooks/use-precompiled";
import { NAV_TRAIL_NAME } from "../hanoi/nav-trail-lanes";

const MIRROR_FAR = 34;
const MIRROR_INTERVAL = 4;

export function createMirrorFilter(camera: T.PerspectiveCamera) {
  const hidden: T.Object3D[] = [];
  const matrix = new T.Matrix4();
  const sphere = new T.Sphere();
  const frustum = new T.Frustum();

  function inView(mesh: T.InstancedMesh) {
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    // Một lô có thể trải khắp phố. Giữ cả lô nếu gương thấy dù chỉ một thân hoặc tán.
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      matrix.premultiply(mesh.matrixWorld);
      sphere.copy(mesh.geometry.boundingSphere!).applyMatrix4(matrix);
      if (frustum.intersectsSphere(sphere)) return true;
    }
    return false;
  }

  function visit(object: T.Object3D) {
    // Gương chỉ cần phố quanh xe: bỏ skyline xa và dải mũi tên chỉ đường (dành cho camera chính).
    if (object.name === "hanoi-skyline" || object.name === NAV_TRAIL_NAME ||
        (object instanceof T.InstancedMesh &&
          object.parent?.name.startsWith("hanoi:street-trees:") && !inView(object))) {
      hidden.push(object);
      object.visible = false;
    }
  }

  return {
    apply(scene: T.Scene) {
      camera.updateMatrixWorld();
      matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(matrix, camera.coordinateSystem);
      scene.traverseVisible(visit);
    },
    restore() {
      for (const object of hidden) object.visible = true;
      hidden.length = 0;
    },
  };
}

// Tâm kính, góc xoay vào trong và kích thước đo trên hood_view (m).
// Hai xe dùng exterior của cabin đã được đổi sang hệ trục thân xe (+Z về trước).
type Face = [
  x: number,
  y: number,
  z: number,
  yaw: number,
  width: number,
  height: number,
];
const SIDES: Partial<Record<VehicleCode, [Face, Face]>> = {
  car: [
    [0.886, 1.116, 0.19, 0.16, 0.096, 0.037],
    [-0.854, 1.116, 0.104, -0.55, 0.096, 0.037],
  ],
  jeep: [
    [0.897, 1.313, 0.197, 0.16, 0.108, 0.038],
    [-0.874, 1.313, 0.065, -0.55, 0.108, 0.038],
  ],
  sedan_ev: [
    [0.934, 1.024, 0.415, 0.635, 0.134, 0.082],
    [-0.942, 1.023, 0.269, -1.03, 0.134, 0.082],
  ],
  fullsize_suv: [
    [0.924, 1.22, 0.417, 0.55, 0.151, 0.108],
    [-0.93, 1.22, 0.275, -0.94, 0.151, 0.108],
  ],
  suv: [
    [0.936, 1.311, 0.42, 0.55, 0.13, 0.083],
    [-0.928, 1.311, 0.273, -0.94, 0.13, 0.083],
  ],
  sport: [
    [0.934, 0.79, 0.356, 0.16, 0.12, 0.054],
    [-0.917, 0.79, 0.22, -0.55, 0.12, 0.054],
  ],
  supercar: [
    [0.934, 0.779, 0.319, 0.16, 0.12, 0.054],
    [-0.918, 0.78, 0.183, -0.55, 0.12, 0.054],
  ],
  coupe: [
    [0.9, 0.936, -0.286, 0.35, 0.098, 0.052],
    [-0.876, 0.936, -0.422, -0.74, 0.098, 0.052],
  ],
  classic: [
    [0.681, 1.058, -0.009, 0.16, 0.065, 0.065],
    [-0.676, 1.058, -0.056, -0.55, 0.065, 0.065],
  ],
  supercar_ev: [
    [0.992, 0.937, 0.489, 0.37, 0.177, 0.09],
    [-0.995, 0.929, 0.385, -0.54, 0.177, 0.09],
  ],
  muscle: [
    [0.956, 0.949, 0.446, 0.37, 0.182, 0.098],
    [-0.96, 0.936, 0.357, -0.54, 0.182, 0.098],
  ],
};

const warmed = new WeakSet<object>();

export function mirrorGeometry({
  kind,
  eye,
  lift,
  cabin,
  center,
}: Pick<RearMirrorsProps, "kind" | "eye" | "lift" | "cabin" | "center">) {
  const sides = SIDES[kind];
  if (!sides) return null;
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  function face(
    [x, y, z, yaw, w, h]: Face,
    u: number,
    span: number,
    middle = false,
  ) {
    const start = positions.length / 3;
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI) / 12;
      const r = kind === "classic" && !middle ? h / 2 : h * 0.24;
      const dx = Math.sign(Math.cos(a)) * (w / 2 - r) + Math.cos(a) * r;
      const dy = Math.sign(Math.sin(a)) * (h / 2 - r) + Math.sin(a) * r;
      if (middle && cabin.family !== "classic") {
        // Kính nghiêng theo hai trục, lấy vô-lăng làm gốc như CabinInterior.
        const [sx, sy, sz] = cabin.scale;
        positions.push(
          center[0] - (x + dx) * sx,
          center[1] + (y + dy - 0.084 * dx) * sy,
          center[2] - (z + 0.276 * dx + 0.1 * dy) * sz,
        );
      } else
        positions.push(x - Math.cos(yaw) * dx, y + dy, z + Math.sin(yaw) * dx);
      // Đảo trái phải và đổi trục V của render target sang UV mặt kính.
      uv.push(u - (dx * span) / w, 0.5 - (dy * span * 2) / w);
      if (i >= 2) indices.push(start, start + i - 1, start + i);
    }
  }
  const middle: Record<CabinStyle["family"], Face> = {
    classic: [0, eye[1] + 0.035, eye[2] + 0.63, -0.22, 0.242, 0.063],
    corsa: [0.297, 0.444, 0.074, 0, 0.201, 0.05],
    falco: [0.298, 0.451, 0.064, 0, 0.202, 0.05],
    strale: [0.298, 0.45, 0.086, 0, 0.184, 0.056],
  };
  face(middle[cabin.family], 0.5, 0.68, true);
  for (const [i, [x, y, z, yaw, w, h]] of sides.entries()) {
    face([x, y + lift, z, yaw, w, h], i === 0 ? 0.79 : 0.21, 0.4);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  return geometry;
}

interface RearMirrorsProps {
  kind: VehicleCode;
  eye: [number, number, number];
  cabin: Pick<CabinStyle, "family" | "scale">;
  center: [number, number, number];
  lift: number;
  vehicle: RefObject<T.Group | null>;
  view: RefObject<boolean>;
}

export function RearMirrors({
  kind,
  eye,
  cabin,
  center,
  lift,
  vehicle,
  view,
}: RearMirrorsProps) {
  const group = useRef<T.Group>(null);
  const frame = useRef(0);
  const geometry = useMemo(
    () => mirrorGeometry({ kind, eye, lift, cabin, center }),
    [kind, eye, lift, cabin, center],
  );
  const gl = useThree((s) => s.gl);
  // Target khác định dạng lượt vẽ chính bắt GPU biên dịch lại pipeline cả phố ở lần V đầu (đơ ~2 s).
  const target = useMemo(() => {
    const main = scenePassTarget(gl);
    if (!main) return new T.RenderTarget(256, 128);
    const copy = main.clone();
    copy.setSize(256, 128);
    return copy;
  }, [gl]);
  const rear = useMemo(() => new T.PerspectiveCamera(40, 2, 0.25, MIRROR_FAR), []);
  const filter = useMemo(() => createMirrorFilter(rear), [rear]);
  useDispose(target, (t) => t.dispose());
  useDispose(geometry, (g) => g?.dispose());
  useFrame(({ gl: renderer, scene, camera }) => {
    const gl: unknown = renderer;
    if (!(gl instanceof T.WebGPURenderer)) return;
    if (!warmed.has(gl) && vehicle.current) {
      // Biên dịch nền cảnh vào target gương một lần mỗi renderer; duyệt cả phố mỗi lần lên xe tốn CPU.
      warmed.add(gl);
      void precompile(gl as never, scene, rear, scene);
    }
    const car = vehicle.current;
    if (!group.current || !car) return;
    group.current.visible = view.current;
    if (!view.current || !car.visible) {
      frame.current = 0;
      return;
    }
    if (frame.current > 0) {
      frame.current--;
      return;
    }
    const sun = scene.getObjectByProperty("isDirectionalLight", true);
    const shadow = sun instanceof T.DirectionalLight && sun.castShadow ? sun.shadow : null;
    // Ở mức Trung, lệch một khung để gương không tranh lượt cập nhật bóng của camera chính.
    if (shadow && !shadow.autoUpdate && shadow.needsUpdate && shadow.map) return;
    car.localToWorld(rear.position.set(eye[0], eye[1], eye[2] - 0.18));
    car.getWorldQuaternion(rear.quaternion);
    // Phím nhìn sau vẫn giữ view.current trong city nhưng camera đã ra sau cốp.
    if (Math.abs(camera.quaternion.dot(rear.quaternion)) > Math.SQRT1_2) return;
    rear.rotateX(-0.105);
    frame.current = MIRROR_INTERVAL - 1;
    const previous = gl.getRenderTarget();
    const { toneMapping, outputColorSpace } = gl;
    const auto = shadow?.autoUpdate ?? false;
    const pending = shadow?.needsUpdate ?? false;
    car.visible = false;
    try {
      if (shadow) shadow.autoUpdate = shadow.needsUpdate = false;
      filter.apply(scene);
      // Cùng thiết lập với lượt vẽ chính (tuyến hậu kỳ tự tone map) nên khóa pipeline trùng nhau.
      gl.toneMapping = T.NoToneMapping;
      gl.outputColorSpace = T.ColorManagement.workingColorSpace;
      gl.setRenderTarget(target);
      gl.render(scene, rear);
    } finally {
      filter.restore();
      if (shadow) {
        shadow.autoUpdate = auto;
        shadow.needsUpdate = pending;
      }
      gl.setRenderTarget(previous);
      gl.toneMapping = toneMapping;
      gl.outputColorSpace = outputColorSpace;
      car.visible = true;
    }
  });
  if (!geometry) return null;
  return (
    <group ref={group} visible={false}>
      <mesh geometry={geometry}>
        {/* r186 có thể tạo binding từ texture gương xe trước sau khi target đã hủy. */}
        <meshBasicMaterial
          map={target.texture}
          customProgramCacheKey={() => target.texture.uuid}
        />
      </mesh>
      {kind === "classic" && (
        <group position={[0, eye[1] + 0.035, eye[2] + 0.63]} rotation-y={-0.22}>
          <mesh position-z={0.012}>
            <boxGeometry args={[0.256, 0.077, 0.02]} />
            <meshBasicMaterial color="#181b22" />
          </mesh>
          <mesh position={[0, 0.047, 0.035]}>
            <boxGeometry args={[0.022, 0.038, 0.055]} />
            <meshBasicMaterial color="#181b22" />
          </mesh>
        </group>
      )}
    </group>
  );
}
