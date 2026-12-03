import { useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { Matrix4, Quaternion, Vector3, type Group, type Object3D } from "three/webgpu";
import type { VaultSupport } from "@avoria/game-config";
import { vaultPlantWeight } from "../hooks/use-foot-animation";
import { solveTwoBone } from "../rider-rig";

// The rig's palm is above its contact skin when measured from its knuckle bones.
const PALM_GAP = 0.055;
const MAX_LEAN = 0.42;

function bindHand(root: Object3D) {
  const get = (name: string) => root.getObjectByName(`mixamorig${name}`);
  const spine = get("Spine");
  const arm = get("LeftArm");
  const elbow = get("LeftForeArm");
  const wrist = get("LeftHand");
  const middle = get("LeftHandMiddle1");
  const index = get("LeftHandIndex1");
  const pinky = get("LeftHandPinky1");
  if (!spine || !arm || !elbow || !wrist || !middle || !index || !pinky) return;
  return { spine, arm, elbow, wrist, middle, index, pinky };
}

type HandRig = NonNullable<ReturnType<typeof bindHand>>;

export function VaultHand({
  support,
  yaw,
  progress,
}: {
  support: VaultSupport;
  yaw: number;
  progress: RefObject<number>;
}) {
  const anchor = useRef<Group>(null);
  const rig = useRef<HandRig | undefined>(undefined);
  const pose = useMemo(() => {
    const forward = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const inward = new Vector3(-forward.z, 0, forward.x);
    return {
      point: new Vector3(support.x, support.height + PALM_GAP, support.y),
      palmBasis: new Matrix4().makeBasis(inward, forward, new Vector3().crossVectors(inward, forward)),
      across: new Vector3(), along: new Vector3(), normal: new Vector3(),
      palmOffset: new Vector3(), target: new Vector3(), shoulder: new Vector3(),
      wrist: new Vector3(), pivot: new Vector3(), from: new Vector3(), toward: new Vector3(),
      restBasis: new Matrix4(), wristRotation: new Quaternion(), rotation: new Matrix4(),
      desired: new Quaternion(), parentRotation: new Quaternion(), worldRotation: new Quaternion(),
    };
  }, [support, yaw]);

  useFrame(() => {
    const weight = vaultPlantWeight(progress.current);
    const root = anchor.current?.parent;
    if (!root || weight <= 0) return;
    rig.current ??= bindHand(root);
    if (!rig.current) return;
    const { spine, arm, elbow, wrist, middle, index, pinky } = rig.current;
    if (!wrist.parent || !spine.parent) return;
    const p = pose;

    wrist.getWorldPosition(p.wrist);
    middle.getWorldPosition(p.palmOffset).sub(p.wrist).multiplyScalar(0.65);
    p.along.copy(p.palmOffset).normalize();
    index.getWorldPosition(p.across).sub(pinky.getWorldPosition(p.normal)).normalize();
    p.normal.crossVectors(p.across, p.along);
    if (p.normal.lengthSq() < 1e-8) return;
    p.normal.normalize();
    p.across.crossVectors(p.along, p.normal);
    p.restBasis.makeBasis(p.across, p.along, p.normal).invert();
    wrist.getWorldQuaternion(p.wristRotation);
    p.rotation.multiplyMatrices(p.palmBasis, p.restBasis);
    p.desired.setFromRotationMatrix(p.rotation).multiply(p.wristRotation);
    p.desired.slerp(p.wristRotation, 1 - weight);
    p.worldRotation.copy(p.wristRotation).invert().premultiply(p.desired);
    p.target.copy(p.point).sub(p.palmOffset.applyQuaternion(p.worldRotation));

    // A short lean lets the wrist reach the rail without stretching the arm.
    arm.getWorldPosition(p.shoulder);
    elbow.getWorldPosition(p.from);
    const reach = (p.shoulder.distanceTo(p.from) + p.from.distanceTo(p.wrist)) * 0.96;
    if (p.shoulder.distanceTo(p.target) > reach) {
      spine.getWorldPosition(p.pivot);
      p.from.subVectors(p.shoulder, p.pivot).normalize();
      p.toward.subVectors(p.target, p.pivot).normalize();
      p.worldRotation.setFromUnitVectors(p.from, p.toward);
      p.parentRotation.identity();
      const angle = p.parentRotation.angleTo(p.worldRotation);
      p.worldRotation.slerp(p.parentRotation, 1 - weight * Math.min(1, MAX_LEAN / Math.max(angle, 1e-5)));
      spine.getWorldQuaternion(p.parentRotation);
      spine.quaternion.copy(p.worldRotation.multiply(p.parentRotation));
      spine.quaternion.premultiply(spine.parent.getWorldQuaternion(p.parentRotation).invert());
      spine.updateWorldMatrix(false, true);
    }

    wrist.getWorldPosition(p.wrist);
    p.target.lerp(p.wrist, 1 - weight);
    solveTwoBone(arm, elbow, wrist, p.target);
    wrist.quaternion.copy(wrist.parent.getWorldQuaternion(p.parentRotation).invert().multiply(p.desired));
  });

  return <group ref={anchor} />;
}
