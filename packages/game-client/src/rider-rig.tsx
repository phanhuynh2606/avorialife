// Tay người lái bám tay lái xe (IK 2 khớp) và ẩn đầu khi nhìn thứ nhất.
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { type VehicleCode } from "@avoria/game-config";
import { vehicleFootrest, vehicleGrip, vehicleKindOf } from "./vehicles";
import * as THREE from "three/webgpu";

const _a = new THREE.Vector3(),
  _b = new THREE.Vector3(),
  _c = new THREE.Vector3(),
  _t = new THREE.Vector3(),
  _grip = new THREE.Vector3(),
  _shoe = new THREE.Quaternion(),
  _wrist = new THREE.Vector3(),
  _x0 = new THREE.Vector3(),
  _x1 = new THREE.Vector3(),
  _up = new THREE.Vector3(0, 1, 0),
  _qa = new THREE.Quaternion(),
  _qb = new THREE.Quaternion(),
  _qp = new THREE.Quaternion(),
  _r0 = new THREE.Quaternion(),
  _r1 = new THREE.Quaternion(),
  _r2 = new THREE.Quaternion();
const clampAcos = (x: number) => Math.acos(Math.min(1, Math.max(-1, x)));
// Khớp cổ chân Mixamo nằm cao hơn đế giày ~10 cm so với mặt bàn đạp
const ANKLE_PEDAL_OFFSET = 0.1;
const ARM_REACH = 0.96;

export function supportFootWeight(speed: number) {
  return 1 - THREE.MathUtils.smoothstep(Math.abs(speed), 0.05, 1.2);
}

/** Move the wrist onto the cabin side while it passes the open door panel. */
export function doorWristClearance(angle: number, x: number, y: number, z: number) {
  const { smoothstep } = THREE.MathUtils;
  return Math.max(0, x + 0.14) * (1 - smoothstep(x, 0.10, 0.28))
    * smoothstep(Math.abs(angle), 0.45, 1.18)
    * smoothstep(y, -0.40, -0.28) * (1 - smoothstep(y, 0.16, 0.30))
    * smoothstep(z, -0.87, -0.70) * (1 - smoothstep(z, 0.04, 0.16));
}

/** IK 2 khớp (vai–khuỷu / hông–gối) giải tích: đưa đầu khớp tới `target`, luôn giữ độ gập tối thiểu tránh duỗi thẳng gây giật trục. */
export function solveTwoBone(upper: THREE.Object3D, fore: THREE.Object3D, hand: THREE.Object3D, target: THREE.Vector3, reach = ARM_REACH) {
  upper.getWorldPosition(_a);
  fore.getWorldPosition(_b);
  hand.getWorldPosition(_c);
  const lab = _b.distanceTo(_a),
    lcb = _c.distanceTo(_b);
  // Giới hạn tầm với để khuỷu luôn gập nhẹ ổn định, không bao giờ thẳng hàng làm axis0 lật 180° giữa 2 frame
  const lat = Math.min(Math.max(target.distanceTo(_a), 0.01), (lab + lcb) * reach);
  const ac = _x0.subVectors(_c, _a).normalize();
  const ab = _x1.subVectors(_b, _a).normalize();
  const ac_ab0 = clampAcos(ac.dot(ab));
  const ba_bc0 = clampAcos(_t.subVectors(_a, _b).normalize().dot(_x1.subVectors(_c, _b).normalize()));
  const at = _t.subVectors(target, _a).normalize();
  const ac_at0 = clampAcos(ac.dot(at));
  const ac_ab1 = clampAcos((lcb * lcb - lab * lab - lat * lat) / (-2 * lab * lat));
  const ba_bc1 = clampAcos((lat * lat - lab * lab - lcb * lcb) / (-2 * lab * lcb));
  // trục gập: pháp tuyến mặt phẳng vai–khuỷu–cổ tay; nếu thẳng hàng thì lấy trục ngang vuông góc với ac thay vì bỏ qua frame
  const axis0 = _x1.subVectors(_b, _a).cross(ac).negate();
  if (axis0.lengthSq() < 1e-6) axis0.copy(_up).cross(ac);
  if (axis0.lengthSq() < 1e-6) axis0.set(1, 0, 0);
  axis0.normalize();
  const axis1 = _c.copy(ac).cross(at);
  _r0.setFromAxisAngle(axis0, ac_ab1 - ac_ab0);
  _r1.setFromAxisAngle(axis0, ba_bc1 - ba_bc0);
  if (axis1.lengthSq() > 1e-10) _r2.setFromAxisAngle(axis1.normalize(), ac_at0);
  else _r2.identity();
  upper.getWorldQuaternion(_qa);
  fore.getWorldQuaternion(_qb);
  upper.parent!.getWorldQuaternion(_qp);
  // thế giới mới: vai = r2·r0·vai, khuỷu = r2·r1·r0·khuỷu → đổi lại về toạ độ cha
  _qa.premultiply(_r0).premultiply(_r2);
  _qb.premultiply(_r0).premultiply(_r1).premultiply(_r2);
  upper.quaternion.copy(_qp.invert().multiply(_qa));
  fore.quaternion.copy(_qa.invert().multiply(_qb));
  upper.updateMatrixWorld(true);
}

// Lòng bàn tay ở khoảng 80% đoạn từ cổ tay tới gốc ngón giữa.
export function solveHandlebarGrip(
  u: THREE.Object3D,
  f: THREE.Object3D,
  h: THREE.Object3D,
  knuckle: THREE.Object3D,
  target: THREE.Vector3,
) {
  const reach =
    knuckle.getWorldPosition(_x0).distanceTo(h.getWorldPosition(_wrist)) * 0.8;
  // Vươn xương đòn theo tay xa khi góc lái vượt tầm với của khuỷu.
  const shoulder = u.parent;
  u.getWorldPosition(_a);
  const arm = f.getWorldPosition(_b).distanceTo(_a) + _b.distanceTo(_wrist);
  const gap = target.distanceTo(_a) - reach - arm * ARM_REACH;
  if (gap > 0 && shoulder?.parent) {
    shoulder.getWorldPosition(_c);
    const from = _x0.subVectors(_a, _c);
    const to = _x1.subVectors(target, _c).normalize();
    const amount = Math.min(1, (gap / from.length()) * 1.6);
    _qa
      .setFromUnitVectors(from.normalize(), to)
      .slerp(_qb.identity(), 1 - amount);
    _qa.multiply(shoulder.getWorldQuaternion(_qb));
    shoulder.quaternion.copy(
      shoulder.parent.getWorldQuaternion(_qp).invert().multiply(_qa),
    );
  }
  const direction = _x1.subVectors(target, u.getWorldPosition(_a)).normalize();
  _wrist.copy(target).addScaledVector(direction, -reach);
  solveTwoBone(u, f, h, _wrist);
  h.getWorldPosition(_wrist);
  const from = knuckle.getWorldPosition(_x0).sub(_wrist).normalize();
  const to = _x1.subVectors(target, _wrist).normalize();
  _qa.setFromUnitVectors(from, to).multiply(h.getWorldQuaternion(_qb));
  h.quaternion.copy(f.getWorldQuaternion(_qp).invert().multiply(_qa));
}

// [hips, spine, spine1, spine2, head, turnLean] (rad): dựng thẳng hông từ clip lái ô tô rồi chia đều độ ngả theo từng xe.
const DEFAULT_BIKE_POSTURE = [0.24, 0.14, 0.1, 0.04, -0.32, 0.18] as const;
const BIKE_POSTURE: Partial<
  Record<VehicleCode, readonly [number, number, number, number, number, number]>
> = {
  bicycle: [0.28, 0.24, 0.16, 0.08, -0.46, 0.14],
  ebike: [0.28, 0.22, 0.14, 0.06, -0.42, 0.26],
  motorbike: DEFAULT_BIKE_POSTURE,
  scooter_ev: DEFAULT_BIKE_POSTURE,
  adventure: [0.26, 0.18, 0.12, 0.06, -0.4, 0],
};

/**
 * Chỉnh xương SAU khi clip đã cập nhật (gắn ngay sau <Avatar> nên useFrame chạy sau mixer):
 * đang lái thì ngả thân người về trước để với tới tay lái tự nhiên, hai tay nắm đúng ghi-đông/vô-lăng và đầu ngoái theo hướng đánh lái;
 * góc thứ nhất thu nhỏ đầu để camera không thấy trong mặt.
 */
export function RiderRig({
  hide,
  steer,
  speed,
  vehicle,
  bicycleTransition = false,
  keepDoorWristClear = false,
}: {
  hide: { current: boolean };
  steer: { current: number };
  speed: { current: number };
  /** null = không lái */
  vehicle: VehicleCode | null;
  bicycleTransition?: boolean;
  keepDoorWristClear?: boolean;
}) {
  const anchor = useRef<THREE.Group>(null);
  const bones = useRef<Record<string, THREE.Object3D | undefined> | null>(null);
  const look = useRef(0);
  useFrame((_, dt) => {
    const rig = anchor.current?.parent;
    if (!rig) return;
    // đổi giới tính/tải lại mô hình thì xương cũ rời khỏi cây → tìm lại
    let n: THREE.Object3D | null | undefined = bones.current?.head;
    while (n && n !== rig) n = n.parent;
    if (!n) bones.current = null;
    if (!bones.current) {
      const get = (n: string) => rig.getObjectByName(`mixamorig${n}`);
      const b = {
        hips: get("Hips"),
        head: get("Head"),
        spine: get("Spine"),
        spine1: get("Spine1"),
        spine2: get("Spine2"),
      } as Record<string, THREE.Object3D | undefined>;
      for (const side of ["Left", "Right"])
        for (const j of ["Arm", "ForeArm", "Hand", "HandMiddle1", "UpLeg", "Leg", "Foot"]) b[side + j] = get(side + j);
      if (!b.head) return;
      bones.current = b;
    }
    const b = bones.current;
    const frame = rig.parent;
    if (keepDoorWristClear) {
      const passengerDoor = frame?.getObjectByName("door_passenger");
      const opposite = (passengerDoor?.rotation.y ?? 0) > 0;
      const door = opposite ? passengerDoor : frame?.getObjectByName("door_driver");
      const side = opposite ? -1 : 1;
      const { RightArm, RightForeArm, RightHand } = b;
      if (door && RightArm && RightForeArm && RightHand) {
        door.worldToLocal(RightHand.getWorldPosition(_wrist));
        const clearance = doorWristClearance(door.rotation.y, side * _wrist.x, _wrist.y, _wrist.z);
        if (clearance > 0) {
          _wrist.x -= side * clearance;
          solveTwoBone(RightArm, RightForeArm, RightHand, door.localToWorld(_wrist));
        }
      }
      b.head!.scale.setScalar(hide.current ? 0.001 : 1);
      return;
    }
    look.current += ((vehicle ? steer.current * 0.45 : 0) - look.current) * Math.min(1, dt * 5);
    if (!vehicle || !frame) {
      if (Math.abs(look.current) > 0.001) b.head!.rotateY(look.current);
      b.head!.scale.setScalar(hide.current ? 0.001 : 1);
      return;
    }
    // Dựng hông từ clip lái ô tô và chia đều độ ngả cột sống theo dáng từng xe hai bánh.
    const isCar = vehicleKindOf(vehicle) === "car";
    if (!bicycleTransition) {
      if (isCar) {
        b.spine?.rotateX(0.1);
        b.spine1?.rotateX(0.08);
        b.spine2?.rotateX(0.08);
        b.head!.rotateX(-0.14);
      } else {
        const [hips, spine, spine1, spine2, head, turnLean] =
          BIKE_POSTURE[vehicle] ?? DEFAULT_BIKE_POSTURE;
        const turn = steer.current;
        const extra = turnLean * Math.abs(turn);
        b.hips?.rotateX(hips);
        b.spine?.rotateX(spine + extra);
        b.spine1?.rotateX(spine1 + extra * 0.5);
        b.spine2?.rotateX(spine2);
        if (turn) b.spine2?.rotateY(turn * 0.45);
        // Ngẩng đầu bù lại để vẫn nhìn thẳng mặt đường.
        b.head!.rotateX(head - extra * 1.2);
      }
    }
    if (Math.abs(look.current) > 0.001) b.head!.rotateY(look.current);
    b.head!.scale.setScalar(hide.current ? 0.001 : 1);
    frame.updateWorldMatrix(true, true);
    const rest = vehicleFootrest(vehicle);
    for (const [side, name] of [[1, "Left"], [-1, "Right"]] as const) {
      const u = b[name + "Arm"],
        f = b[name + "ForeArm"],
        h = b[name + "Hand"];
      if (u && f && h) {
        const target = frame.localToWorld(vehicleGrip(vehicle, side, steer.current, speed.current, _grip));
        if (bicycleTransition) {
          // Bù khác biệt chiều dài tay giữa các preset khi clip đã đưa tay tới tay nắm.
          h.getWorldPosition(_wrist);
          const gripWeight = 1 - THREE.MathUtils.smoothstep(_wrist.distanceTo(target), 0.12, 0.24);
          if (gripWeight > 0) solveTwoBone(u, f, h, target.lerp(_wrist, 1 - gripWeight));
        } else {
          const knuckle = b[name + "HandMiddle1"];
          if (knuckle && !isCar) {
            solveHandlebarGrip(u, f, h, knuckle, target);
          } else {
            solveTwoBone(u, f, h, target);
          }
        }
      }
      if (bicycleTransition) continue;
      const pedal = rest || isCar ? undefined : frame.getObjectByName(side === 1 ? "pedal_l" : "pedal_r");
      const ul = b[name + "UpLeg"],
        lg = b[name + "Leg"],
        ft = b[name + "Foot"];
      if ((pedal || rest) && ul && lg && ft) {
        if (pedal) frame.worldToLocal(pedal.getWorldPosition(_grip));
        else if (rest) _grip.set(side * rest[0], rest[1], rest[2]);
        _grip.z -= 0.055;
        const support = side === 1 && !isCar ? supportFootWeight(speed.current) : 0;
        // Node bàn đạp nằm giữa bản dày 2 cm, gác chân đã đo ở mặt trên.
        _grip.y += ANKLE_PEDAL_OFFSET + (pedal ? 0.01 : 0);
        if (support) _grip.lerp(_t.set(0.29, ANKLE_PEDAL_OFFSET, -0.09), support);
        frame.localToWorld(_grip);
        ft.getWorldQuaternion(_shoe);
        solveTwoBone(ul, lg, ft, _grip, 0.995);
        ft.quaternion.copy(lg.getWorldQuaternion(_qp).invert().multiply(_shoe));
      }
    }
  });
  return <group ref={anchor} />;
}
