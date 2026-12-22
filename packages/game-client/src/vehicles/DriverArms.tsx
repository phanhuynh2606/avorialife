import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import * as T from "three/webgpu";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { PLAYER_HEIGHT, presetModelUrl } from "@avoria/game-config";

import type { Outfit } from "@avoria/contracts";
import { CATALOG, slotsOf, WARDROBE_CONFIG } from "@avoria/game-config/wardrobe";
import { dyeable, hiddenSkin, visibleSkin, wardrobeUrl } from "../avatar/OutfitParts";
import { dyesOf, MALE_REF } from "../avatar/PresetAvatar";
import { relaxHands } from "../avatar/relax-hands";
import { clipFitter } from "../avatar/retarget";
import { VEHICLE_ANIMATIONS_URL } from "../avatar/constants";
import { useDispose } from "../hooks/use-dispose";

interface DriverArmsProps {
  wheel: T.Object3D;
  preset: string;
  outfit?: Outfit;
  radius: number;
}

const catalogOf = (outfit?: Outfit) => CATALOG[outfit?.body === "nu" ? "Nữ" : "Nam"]!;

export function DriverArms({ wheel, preset, outfit, radius }: DriverArmsProps) {
  const catalog = catalogOf(outfit);
  // Chỉ những món có tay áo hoặc đeo ở tay mới lọt vào khung nhìn người lái.
  const worn = outfit?.items.filter((item) => /^(top|dress)$/.test(WARDROBE_CONFIG.items[item]?.slot ?? "") || /^(watch|bracelet)/.test(item)) ?? [];
  const scenes = useGLTF(
    outfit ? [MALE_REF, wardrobeUrl(catalog, "base"), ...worn.map((item) => wardrobeUrl(catalog, item))] : [presetModelUrl(preset)],
    true,
  ).map((gltf) => gltf.scene);
  const scene = scenes[outfit ? 1 : 0]!;
  const key = JSON.stringify(outfit);
  const { animations } = useGLTF(VEHICLE_ANIMATIONS_URL);
  const driver = useMemo(() => {
    const avatar = clone(scene);
    avatar.scale.setScalar(1);
    avatar.scale.setScalar(
      PLAYER_HEIGHT /
        new T.Box3().setFromObject(avatar).getSize(new T.Vector3()).y,
    );
    const source = T.AnimationClip.findByName(animations, "car_enter_supercar");
    if (!source) throw Error("Thiếu tư thế lái Supercar");
    let clip = source;
    const dyed: T.Material[] = [];
    if (outfit) {
      relaxHands(avatar, scenes[0]!);
      clip = clipFitter(avatar, scenes[0]!)(source);
      const body = avatar.getObjectByProperty("isSkinnedMesh", true) as T.SkinnedMesh;
      const hidden = hiddenSkin(catalog, slotsOf(catalog, outfit.items));
      avatar.traverse((o) => {
        if (!(o instanceof T.SkinnedMesh)) return;
        const kept = visibleSkin(o.geometry, hidden);
        o.geometry = o.geometry.clone().setIndex(kept);
      });
      const dyes = dyesOf(outfit);
      for (const part of scenes.slice(2))
        part.traverse((o) => {
          if (!(o instanceof T.SkinnedMesh)) return;
          const { material, paint } = dyeable(o.material);
          paint?.(dyes);
          if (material !== o.material) dyed.push(material);
          const mesh = new T.SkinnedMesh(o.geometry, material);
          mesh.bind(body.skeleton, o.bindMatrix);
          body.parent!.add(mesh);
        });
    }
    const mixer = new T.AnimationMixer(avatar);
    const action = mixer.clipAction(clip);
    action.clampWhenFinished = true;
    action.setLoop(T.LoopOnce, 1).play();
    mixer.update(clip.duration);
    avatar.rotation.y = Math.PI;
    const bone = (name: string) => avatar.getObjectByName("mixamorig" + name)!;
    const pos = (b: T.Object3D) => b.getWorldPosition(new T.Vector3());
    avatar.position.add(
      new T.Vector3(-0.345, 0.43, 0.21).sub(pos(bone("Hips"))),
    );
    // Keep only arm triangles, including when looking across or behind the seat.
    avatar.traverse((mesh) => {
      if (!(mesh instanceof T.SkinnedMesh)) return;
      const geometry = mesh.geometry;
      const skin = geometry.getAttribute("skinIndex");
      const weights = geometry.getAttribute("skinWeight");
      const arm = mesh.skeleton.bones.map((b) =>
        /(?:Left|Right)(?:Arm|ForeArm|Hand)/.test(b.name),
      );
      const indices: number[] = [];
      const count = geometry.index?.count ?? skin.count;
      for (let i = 0; i < count; i += 3) {
        const vertex = geometry.index?.getX(i) ?? i;
        let weight = 0;
        for (let j = 0; j < 4; j++)
          if (arm[skin.getComponent(vertex, j)])
            weight += weights.getComponent(vertex, j);
        if (weight > 0.5)
          indices.push(
            vertex,
            geometry.index?.getX(i + 1) ?? i + 1,
            geometry.index?.getX(i + 2) ?? i + 2,
          );
      }
      mesh.geometry = geometry.clone();
      mesh.geometry.setIndex(indices);
      mesh.frustumCulled = false;
    });
    const arms = ["Left", "Right"].map((side) => {
      const upper = bone(side + "Arm"),
        lower = bone(side + "ForeArm"),
        hand = bone(side + "Hand");
      // First-person shoulder anchors keep the short preset arms in reach at full lock.
      upper.position.copy(
        upper.parent!.worldToLocal(
          new T.Vector3(side === "Left" ? -0.501 : -0.189, 0.81, 0.022),
        ),
      );
      // Derive the curl axis from this avatar’s palm, independent of the bone roll.
      const forward = pos(bone(side + "HandMiddle1"))
        .sub(pos(hand))
        .normalize();
      const across = pos(bone(side + "HandIndex1"))
        .sub(pos(bone(side + "HandPinky1")))
        .normalize();
      const palm = new T.Vector3()
        .crossVectors(across, forward)
        .normalize()
        .multiplyScalar(side === "Left" ? -1 : 1);
      const sign = side === "Left" ? -1 : 1;
      // Align the knuckle row with the rim tangent and curl around its 24 mm section.
      const tangent = new T.Vector3()
        .crossVectors(forward, palm)
        .multiplyScalar(sign)
        .normalize();
      const orientation = new T.Quaternion()
        .setFromRotationMatrix(
          new T.Matrix4().makeBasis(
            forward.clone().multiplyScalar(sign),
            tangent,
            palm.clone().negate(),
          ),
        )
        .invert();
      const gripRotation = hand
        .getWorldQuaternion(new T.Quaternion())
        .premultiply(orientation);
      const wrist = pos(hand)
        .sub(pos(bone(side + "HandMiddle1")))
        .applyQuaternion(orientation);
      const tilt = new T.Quaternion().setFromAxisAngle(
        new T.Vector3(0, 0, 1),
        sign * 0.32,
      );
      // Pivot around the rim contact to keep the wrist outside the spokes.
      const wrap = new T.Quaternion().setFromAxisAngle(
        new T.Vector3(0, 1, 0),
        sign * 0.92,
      );
      gripRotation.premultiply(tilt).premultiply(wrap);
      wrist.applyQuaternion(tilt);
      wrist.x += sign * 0.015;
      wrist.z += 0.048;
      wrist.y += 0.015;
      wrist.applyQuaternion(wrap);
      const thumb = bone(side + "HandThumb2");
      thumb.rotateOnAxis(
        across
          .clone()
          .applyQuaternion(
            thumb.getWorldQuaternion(new T.Quaternion()).invert(),
          ),
        sign * 0.34,
      );
      const axis = tangent.multiplyScalar(sign);
      for (const digit of ["Index", "Middle", "Ring", "Pinky"]) {
        for (const [i, curl] of [0.8, 1.13, 0.72].entries()) {
          const joint = bone(side + "Hand" + digit + (i + 1));
          joint.rotateOnAxis(
            axis
              .clone()
              .applyQuaternion(
                joint.getWorldQuaternion(new T.Quaternion()).invert(),
              ),
            curl,
          );
        }
      }
      return {
        upper,
        lower,
        hand,
        side: sign,
        wrist,
        gripRotation,
        rest: [upper.quaternion.clone(), lower.quaternion.clone()],
        a: pos(upper).distanceTo(pos(lower)),
        b: pos(lower).distanceTo(pos(hand)),
      };
    });
    return { avatar, arms, dyed };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` đại diện cho cả bộ đồ và các tệp đã tải
  }, [scene, animations, key]);
  const scratch = useMemo(
    () => ({
      start: new T.Vector3(),
      elbow: new T.Vector3(),
      target: new T.Vector3(),
      dir: new T.Vector3(),
      pole: new T.Vector3(),
      q: new T.Quaternion(),
      u: new T.Vector3(),
      v: new T.Vector3(),
      origin: new T.Vector3(),
      parent: new T.Quaternion(),
    }),
    [],
  );
  useFrame(() => {
    const { start, elbow, target, dir, pole, q, u, v, origin, parent } =
      scratch;
    function aim(joint: T.Object3D, end: T.Object3D, point: T.Vector3) {
      joint.getWorldPosition(origin);
      end.getWorldPosition(u);
      v.copy(point);
      joint.parent!.getWorldQuaternion(parent).invert();
      q.setFromUnitVectors(
        u.sub(origin).normalize().applyQuaternion(parent),
        v.sub(origin).normalize().applyQuaternion(parent),
      );
      joint.quaternion.premultiply(q);
    }
    if (!driver.avatar.parent?.visible) return;
    for (const {
      upper,
      lower,
      hand,
      side,
      rest,
      a,
      b,
      wrist,
      gripRotation,
    } of driver.arms) {
      upper.quaternion.copy(rest[0]!);
      lower.quaternion.copy(rest[1]!);

      upper.getWorldPosition(start);
      target.copy(wrist);
      target.x += side * radius;
      wheel.localToWorld(target);
      dir.subVectors(target, start);
      const d = T.MathUtils.clamp(
        dir.length(),
        Math.abs(a - b) + 0.001,
        a + b - 0.001,
      );
      dir.normalize();
      const reach = (a * a - b * b + d * d) / (2 * d);
      pole
        .set(side * 0.5, -1, 0.3)
        .transformDirection(driver.avatar.parent!.matrixWorld);
      pole.addScaledVector(dir, -pole.dot(dir)).normalize();
      elbow
        .copy(start)
        .addScaledVector(dir, reach)
        .addScaledVector(pole, Math.sqrt(Math.max(0, a * a - reach * reach)));
      aim(upper, lower, elbow);
      aim(lower, hand, target);
      lower.getWorldQuaternion(parent).invert();
      hand.quaternion
        .copy(parent)
        .multiply(wheel.getWorldQuaternion(q))
        .multiply(gripRotation);
    }
  });
  useDispose(driver.dyed, (materials) => materials.forEach((material) => material.dispose()));
  useDispose(driver.avatar, (avatar) =>
    avatar.traverse((o) => {
      if (o instanceof T.SkinnedMesh) {
        o.skeleton.dispose();
        o.geometry.dispose();
      }
    }),
  );
  return <primitive object={driver.avatar} />;
}

export interface DriverWheel {
  center: [number, number, number];
  radius: number;
  tilt: number;
}

interface LocalDriverProps {
  wheel: DriverWheel;
  preset: string;
  outfit?: Outfit;
  steer: React.RefObject<number>;
}

export function LocalDriver({ wheel, preset, outfit, steer }: LocalDriverProps) {
  const rim = useMemo(() => new T.Object3D(), []);
  useFrame(() => {
    rim.rotation.z = steer.current * 0.82;
  });
  const [x, y, z] = wheel.center;
  // Lab faces -Z. Preserve its shoulder offsets relative to the steering column.
  return (
    <group position={[x - 0.345, y - 0.805, z - 0.296]} rotation-y={Math.PI}>
      <primitive
        object={rim}
        position={[-0.345, 0.805, -0.296]}
        rotation-x={-wheel.tilt}
      />
      <DriverArms wheel={rim} preset={preset} outfit={outfit} radius={wheel.radius} />
    </group>
  );
}
