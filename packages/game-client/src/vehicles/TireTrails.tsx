import {
  createContext,
  useContext,
  useMemo,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";
import { extend, useFrame } from "@react-three/fiber";
import { attribute, float, mix, uv } from "three/tsl";
import * as T from "three/webgpu";
import { HANOI_SURFACE, TIRE_EFFECTS as FX } from "@avoria/game-config";
import { citySurfaceHeight } from "../city-surface";
import { impactTime } from "../hanoi/impact-camera";

const SPRAY_SPEED = 8;
const SPRAY_OPACITY = 0.23;

export function createPool(rain = false) {
  const slots = Array.from({ length: FX.capacity }, () => ({
    center: new T.Vector3(),
    matrix: new T.Matrix4(),
    age: Infinity,
    rate: 1,
    spray: false,
    dust: false,
    mark: false,
  }));
  let next = 0;
  function emit(
    point: T.Vector3,
    dust: boolean,
    from?: T.Vector3,
    spray = false,
  ) {
    const slot = slots[next]!;
    next = (next + 1) % slots.length;
    slot.age = 0;
    slot.rate = 1;
    slot.mark = !!from;
    slot.dust = dust;
    slot.spray = spray;
    slot.center.copy(point);
    if (from) {
      const dx = point.x - from.x,
        dz = point.z - from.z;
      const length = Math.hypot(dx, dz);
      const width = 0.24 / length;
      slot.center.lerp(from, 0.5);
      slot.matrix.set(
        dz * width,
        dx,
        0,
        slot.center.x,
        0,
        0,
        1,
        slot.center.y + 0.012,
        -dx * width,
        dz,
        0,
        slot.center.z,
        0,
        0,
        0,
        1,
      );
    }
    return slot;
  }
  const pool = { slots, emit, rain };
  return pool;
}

const Trails = createContext<ReturnType<typeof createPool> | null>(null);

export function useTirePool() {
  return useContext(Trails);
}

export function useTireTrails(body: RefObject<T.Group | null>, code?: string) {
  const pool = useTirePool();
  return useMemo(
    () => (pool && code ? tireSampler(body, pool) : undefined),
    [pool, body, code],
  );
}

export function tireSampler(
  body: RefObject<T.Group | null>,
  pool: ReturnType<typeof createPool>,
) {
  const contacts = ["l", "r"].map((side) => ({
    side,
    offset: new T.Vector3(),
    last: new T.Vector3(),
    point: new T.Vector3(),
    valid: false,
    puff: 0,
  }));
  let ready = false,
    retry = 0,
    previous = 0,
    yaw = 0,
    turning = 0;
  return (dt: number, speed: number, brake?: number, steer?: number, drift = false) => {
    const car = body.current;
    if (!car || dt <= 0) return;
    if (!ready) {
      // Xe chưa tách bánh: thử lại mỗi giây thay vì duyệt cây GLB mỗi khung.
      if ((retry -= dt) > 0) return;
      retry = 1;
      // Một số GLB đảo tên trước/sau. Trục sau luôn nằm phía -Z trong hệ xe.
      for (const c of contacts) {
        for (const axle of ["r", "f"]) {
          const wheel = car.getObjectByName("wheel_" + axle + "_" + c.side);
          if (!wheel) return;
          car.worldToLocal(wheel.getWorldPosition(c.offset));
          if (c.offset.z < 0) break;
        }
        if (c.offset.z >= 0) return;
      }
      ready = true;
      yaw = car.rotation.y;
    }
    const turn = car.rotation.y - yaw;
    // Remote nhận yaw theo gói tin, giữ tín hiệu cua giữa hai lần cập nhật.
    if (steer === undefined) {
      turning = T.MathUtils.damp(
        turning,
        Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) / dt,
        8,
        dt,
      );
    }
    const braking = brake ?? (Math.abs(previous) - Math.abs(speed)) / dt;
    const corner =
      steer === undefined
        ? turning >= FX.remoteTurnRate
        : Math.abs(steer) >= FX.steering;
    const skid =
      Math.abs(speed) >= FX.skidSpeed &&
      (braking >= FX.brakeDeceleration || corner);
    previous = speed;
    yaw = car.rotation.y;
    for (const c of contacts) {
      c.puff -= dt;
      if (Math.abs(speed) < FX.dustSpeed) {
        c.valid = false;
        continue;
      }
      const p = car.localToWorld(c.point.copy(c.offset));
      const distance = Math.hypot(p.x - c.last.x, p.z - c.last.z);
      if (c.valid && distance < FX.sampleDistance) continue;
      p.y = citySurfaceHeight(p.x, p.z);
      const dust =
        p.y === HANOI_SURFACE.sidewalk ||
        p.y === HANOI_SURFACE.ground ||
        p.y === HANOI_SURFACE.greenery;
      const sliding = (skid || drift) && p.y === HANOI_SURFACE.road;
      if (c.valid && distance <= FX.maxGap) {
        if (sliding && c.last.y === p.y) pool.emit(p, false, c.last);
        const spray =
          pool.rain &&
          p.y === HANOI_SURFACE.road &&
          Math.abs(speed) >= SPRAY_SPEED;
        if ((dust || (sliding && !drift) || spray) && c.puff <= 0) {
          pool.emit(p, dust, undefined, pool.rain && !dust);
          c.puff = FX.puffInterval;
        }
      }
      c.last.copy(p);
      c.valid = true;
    }
  };
}
interface TireTrailsProps {
  rain: boolean;
  enabled: boolean;
  children: ReactNode;
}
export function TireTrails({ rain, enabled, children }: TireTrailsProps) {
  // Đổi thời tiết chỉ bật/tắt nước bắn, không dựng lại pool làm mất vệt bánh đang có.
  const pool = useMemo(() => (enabled ? createPool() : null), [enabled]);
  if (pool) pool.rain = rain;
  return (
    <Trails.Provider value={pool}>
      {children}
      {pool && <TrailMesh pool={pool} />}
    </Trails.Provider>
  );
}

const TrailMaterial = extend(T.MeshBasicNodeMaterial);
function TrailMesh({ pool }: { pool: ReturnType<typeof createPool> }) {
  const mesh = useRef<T.InstancedMesh>(null);
  const { tint, matrix, scale, colorNode, opacityNode } = useMemo(() => {
    const tint = new T.InstancedBufferAttribute(
      new Float32Array(FX.capacity * 4),
      4,
    );
    const colorNode = attribute("tireTint", "vec4");
    const xy = uv().mul(2).sub(1);
    const haze = float(1).sub(xy.dot(xy)).max(0).pow(2);
    // Kênh xanh dương bằng 1 dành cho nước. Tách màn sương thành tia từ điểm tiếp xúc.
    const rays = xy.x.div(xy.y.add(1.25)).mul(36).sin().abs().pow(5);
    const spray = haze.mul(rays.mul(0.8).add(0.2));
    const edge = float(1).sub(xy.x.abs().smoothstep(0.72, 1));
    const tread = edge.mul(xy.x.mul(15).cos().mul(0.14).add(0.86));
    // Alpha âm đánh dấu vệt cao su, alpha dương là khói hoặc bụi.
    const opacityNode = mix(
      colorNode.z.greaterThan(0.9).select(spray, haze),
      tread,
      colorNode.w.lessThan(0).select(1, 0),
    ).mul(colorNode.w.abs());
    return {
      tint,
      scale: new T.Vector3(),
      matrix: new T.Matrix4(),
      colorNode: colorNode.xyz,
      opacityNode,
    };
  }, []);
  useFrame(({ camera }, dt) => {
    const m = mesh.current;
    if (!m) return;
    let count = 0;
    for (const slot of pool.slots) {
      const life = slot.mark ? FX.markSeconds : FX.puffSeconds;
      const elapsed =
        slot.rate === 1 ? slot.age : impactTime(slot.age, slot.rate);
      if (elapsed >= life) continue;
      const age = elapsed / life;
      slot.age += dt;
      if (slot.mark) {
        m.setMatrixAt(count, slot.matrix);
        tint.setXYZW(count, 0.009, 0.008, 0.008, -0.85 * (1 - age));
      } else {
        const size = slot.spray ? 0.72 + age * 1.25 : 0.55 + age * 1.6;
        matrix
          .makeRotationFromQuaternion(camera.quaternion)
          .scale(scale.setScalar(size));
        matrix.setPosition(
          slot.center.x,
          slot.center.y + 0.16 + (slot.spray ? age * (1 - age) : age * 0.68),
          slot.center.z,
        );

        m.setMatrixAt(count, matrix);
        const opacity = 0.48 * (1 - age);
        if (slot.spray)
          tint.setXYZW(count, 0.65, 0.81, 1, SPRAY_OPACITY * (1 - age));
        else if (slot.dust) tint.setXYZW(count, 0.68, 0.37, 0.14, opacity);
        else tint.setXYZW(count, 0.66, 0.69, 0.72, opacity);
      }
      count++;
    }
    m.visible = count > 0;
    m.count = count;
    if (count) {
      m.instanceMatrix.needsUpdate = true;
      tint.needsUpdate = true;
    }
  });
  return (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, FX.capacity]}
      frustumCulled={false}
    >
      <planeGeometry>
        <primitive object={tint} attach="attributes-tireTint" />
      </planeGeometry>
      <TrailMaterial
        transparent
        depthWrite={false}
        side={T.DoubleSide}
        forceSinglePass
        colorNode={colorNode}
        opacityNode={opacityNode}
      />
    </instancedMesh>
  );
}
