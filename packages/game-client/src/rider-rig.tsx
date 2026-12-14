// Tay người lái bám tay lái xe (IK 2 khớp) và ẩn đầu khi nhìn thứ nhất.
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { type VehicleCode } from "@avoria/game-config";
import { vehicleGrip, vehicleKindOf } from "./vehicles";
import * as THREE from "three/webgpu";

const _a = new THREE.Vector3(),
  _b = new THREE.Vector3(),
  _c = new THREE.Vector3(),
  _t = new THREE.Vector3(),
  _grip = new THREE.Vector3(),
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
// Khớp cổ chân Mixamo nằm cao hơn đế giày ~7 cm so với mặt bàn đạp
const ANKLE_PEDAL_OFFSET = 0.07;

/** Move the wrist onto the cabin side while it passes the open door panel. */
export function doorWristClearance(angle: number, x: number, y: number, z: number) {
  const { smoothstep } = THREE.MathUtils;
  return Math.max(0, x + 0.14) * (1 - smoothstep(x, 0.10, 0.28))
    * smoothstep(Math.abs(angle), 0.45, 1.18)
    * smoothstep(y, -0.40, -0.28) * (1 - smoothstep(y, 0.16, 0.30))
    * smoothstep(z, -0.87, -0.70) * (1 - smoothstep(z, 0.04, 0.16));
}

/** IK 2 khớp (vai–khuỷu / hông–gối) giải tích: đưa đầu khớp tới `target`, luôn giữ độ gập tối thiểu tránh duỗi thẳng gây giật trục. */
export function solveTwoBone(upper: THREE.Object3D, fore: THREE.Object3D, hand: THREE.Object3D, target: THREE.Vector3) {
  upper.getWorldPosition(_a);
  fore.getWorldPosition(_b);
  hand.getWorldPosition(_c);
  const lab = _b.distanceTo(_a),
    lcb = _c.distanceTo(_b);
  // Chặn 96% tầm với tối đa để khuỷu luôn gập nhẹ ổn định, không bao giờ thẳng hàng làm axis0 lật 180° giữa 2 frame
  const lat = Math.min(Math.max(target.distanceTo(_a), 0.01), (lab + lcb) * 0.96);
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
        head: get("Head"),
        spine: get("Spine"),
        spine1: get("Spine1"),
        spine2: get("Spine2"),
      } as Record<string, THREE.Object3D | undefined>;
      for (const side of ["Left", "Right"])
        for (const j of ["Arm", "ForeArm", "Hand", "UpLeg", "Leg", "Foot"]) b[side + j] = get(side + j);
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
    // Ngả thân người về trước theo dáng lái ngoài đời (xe 2 bánh ngả nhiều hơn ô tô) để vai tiến gần ghi-đông đủ tầm tay
    if (!bicycleTransition) {
      const isCar = vehicleKindOf(vehicle) === "car";
      b.spine?.rotateX(isCar ? 0.1 : 0.25);
      b.spine1?.rotateX(isCar ? 0.08 : 0.22);
      b.spine2?.rotateX(isCar ? 0.08 : 0.18);
      // Ngẩng đầu bù lại để vẫn nhìn thẳng mặt đường.
      b.head!.rotateX(isCar ? -0.14 : -0.34);
    }
    if (Math.abs(look.current) > 0.001) b.head!.rotateY(look.current);
    b.head!.scale.setScalar(hide.current ? 0.001 : 1);
    frame.updateWorldMatrix(true, true);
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
          solveTwoBone(u, f, h, target);
        }
      }
      if (bicycleTransition) continue;
      const pedal = frame.getObjectByName(side === 1 ? "pedal_l" : "pedal_r");
      const ul = b[name + "UpLeg"],
        lg = b[name + "Leg"],
        ft = b[name + "Foot"];
      if (pedal && ul && lg && ft) {
        pedal.getWorldPosition(_grip);
        _grip.y += ANKLE_PEDAL_OFFSET;
        solveTwoBone(ul, lg, ft, _grip);
      }
    }
  });
  return <group ref={anchor} />;
}
