// Tay người lái bám tay lái xe (IK 2 khớp) và ẩn đầu khi nhìn thứ nhất.
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { type VehicleCode } from "@avoria/game-config";
import { vehicleGrip } from "./vehicles";
import * as THREE from "three/webgpu";

const _a = new THREE.Vector3(),
  _b = new THREE.Vector3(),
  _c = new THREE.Vector3(),
  _t = new THREE.Vector3(),
  _grip = new THREE.Vector3(),
  _x0 = new THREE.Vector3(),
  _x1 = new THREE.Vector3(),
  _qa = new THREE.Quaternion(),
  _qb = new THREE.Quaternion(),
  _qp = new THREE.Quaternion(),
  _r0 = new THREE.Quaternion(),
  _r1 = new THREE.Quaternion(),
  _r2 = new THREE.Quaternion();
const clampAcos = (x: number) => Math.acos(Math.min(1, Math.max(-1, x)));

/** IK 2 khớp (vai–khuỷu) giải tích: đưa cổ tay tới `target` (toạ độ thế giới), giữ mặt phẳng gập khuỷu sẵn có của clip. */
export function solveTwoBone(upper: THREE.Object3D, fore: THREE.Object3D, hand: THREE.Object3D, target: THREE.Vector3) {
  upper.getWorldPosition(_a);
  fore.getWorldPosition(_b);
  hand.getWorldPosition(_c);
  const lab = _b.distanceTo(_a),
    lcb = _c.distanceTo(_b);
  const lat = Math.min(Math.max(target.distanceTo(_a), 0.01), (lab + lcb) * 0.999);
  const ac = _x0.subVectors(_c, _a).normalize();
  const ab = _x1.subVectors(_b, _a).normalize();
  const ac_ab0 = clampAcos(ac.dot(ab));
  const ba_bc0 = clampAcos(_t.subVectors(_a, _b).normalize().dot(_x1.subVectors(_c, _b).normalize()));
  const at = _t.subVectors(target, _a).normalize();
  const ac_at0 = clampAcos(ac.dot(at));
  const ac_ab1 = clampAcos((lcb * lcb - lab * lab - lat * lat) / (-2 * lab * lat));
  const ba_bc1 = clampAcos((lat * lat - lab * lab - lcb * lcb) / (-2 * lab * lcb));
  // trục gập: pháp tuyến mặt phẳng vai–khuỷu–cổ tay; trục xoay hướng: từ a→c sang a→target
  const axis0 = _x1.subVectors(_b, _a).cross(ac).negate().normalize();
  const axis1 = _c.copy(ac).cross(at);
  if (axis0.lengthSq() < 1e-8) return;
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
 * đang lái thì hai tay nắm đúng tay nắm/vô lăng (xoay theo tay lái) và đầu ngoái theo hướng đánh lái;
 * góc thứ nhất thu nhỏ đầu để camera không thấy trong mặt.
 */
export function RiderRig({
  hide,
  steer,
  speed,
  vehicle,
}: {
  hide: { current: boolean };
  steer: { current: number };
  speed: { current: number };
  /** null = không lái */
  vehicle: VehicleCode | null;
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
      const b = { head: get("Head") } as Record<string, THREE.Object3D | undefined>;
      for (const side of ["Left", "Right"]) for (const j of ["Arm", "ForeArm", "Hand"]) b[side + j] = get(side + j);
      if (!b.head) return;
      bones.current = b;
    }
    const b = bones.current;
    look.current += ((vehicle ? steer.current * 0.45 : 0) - look.current) * Math.min(1, dt * 5);
    if (Math.abs(look.current) > 0.001) b.head!.rotateY(look.current);
    b.head!.scale.setScalar(hide.current ? 0.001 : 1);
    // khung xe = nhóm thân người chơi (cha của nhóm nhân vật đã dịch theo VEHICLE_RIDER)
    const frame = rig.parent;
    if (!vehicle || !frame) return;
    frame.updateWorldMatrix(true, true);
    for (const [side, name] of [[1, "Left"], [-1, "Right"]] as const) {
      const u = b[name + "Arm"],
        f = b[name + "ForeArm"],
        h = b[name + "Hand"];
      if (!u || !f || !h) continue;
      const target = frame.localToWorld(vehicleGrip(vehicle, side, steer.current, speed.current, _grip));
      solveTwoBone(u, f, h, target);
    }
  });
  return <group ref={anchor} />;
}
