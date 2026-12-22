import * as THREE from "three/webgpu";

const FINGERS = ["Index", "Middle", "Ring", "Pinky"] as const;
// Độ co mỗi đốt khi thả lỏng, ngón út co nhiều hơn ngón trỏ.
const CURL = { Index: 0.2, Middle: 0.26, Ring: 0.31, Pinky: 0.35 };
const BIND_CURL = 0.12;
// Chia phần xoay cho cẳng tay để cổ tay không bị vặn xoắn.
const FOREARM_SHARE = 0.5;

const point = (root: THREE.Object3D, name: string) => {
  const bone = root.getObjectByName("mixamorig" + name);
  if (!bone) throw new Error("Thiếu xương " + name);
  return bone.getWorldPosition(new THREE.Vector3());
};
/** Hướng mu bàn tay, suy từ vị trí khớp ngón nên không phụ thuộc cách đặt trục xương. */
function handBack(root: THREE.Object3D, side: string) {
  const wrist = point(root, side + "Hand");
  return point(root, side + "HandIndex1")
    .sub(wrist)
    .cross(point(root, side + "HandPinky1").sub(wrist))
    .multiplyScalar(side === "Left" ? 1 : -1)
    .normalize();
}
function turnWorld(bone: THREE.Object3D, axis: THREE.Vector3, angle: number) {
  const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
  const local = axis.clone().applyQuaternion(parent.invert());
  bone.quaternion.premultiply(
    new THREE.Quaternion().setFromAxisAngle(local, angle),
  );
  bone.updateMatrixWorld(true);
}

/**
 * Thân nữ được dựng với lòng bàn tay hướng ra trước, còn clip làm cho male_01 có lòng bàn tay úp vào đùi.
 * Clip chỉ xoay thêm từ tư thế nghỉ nên phải đưa tay về cùng hướng trước khi retarget; ngón co nhẹ luôn thể.
 */
export function relaxHands(model: THREE.Object3D, ref: THREE.Object3D) {
  model.updateMatrixWorld(true);
  ref.updateMatrixWorld(true);
  for (const side of ["Left", "Right"]) {
    const forearm = model.getObjectByName(`mixamorig${side}ForeArm`)!;
    const hand = model.getObjectByName(`mixamorig${side}Hand`)!;
    const axis = point(model, side + "Hand")
      .sub(point(model, side + "ForeArm"))
      .normalize();
    const from = handBack(model, side).projectOnPlane(axis).normalize();
    const to = handBack(ref, side).projectOnPlane(axis).normalize();
    const twist = Math.atan2(from.clone().cross(to).dot(axis), from.dot(to));
    turnWorld(forearm, axis, twist * FOREARM_SHARE);
    turnWorld(hand, axis, twist * (1 - FOREARM_SHARE));
    const back = handBack(model, side);
    for (const finger of FINGERS) {
      const along = point(model, `${side}Hand${finger}2`)
        .sub(point(model, `${side}Hand${finger}1`))
        .normalize();
      const flex = back.clone().cross(along).normalize();
      for (const joint of [1, 2, 3])
        turnWorld(
          model.getObjectByName(`mixamorig${side}Hand${finger}${joint}`)!,
          flex,
          CURL[finger] - BIND_CURL,
        );
    }
  }
}
