import { useFrame, useThree } from "@react-three/fiber";
import type CameraControls from "camera-controls";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three/webgpu";
import {
  FISHING_CONFIG,
  HANOI_SURFACE,
  SERVICE_BUILDINGS,
  serviceBuildingFrame,
  fromHanoiWorld,
  isOnFishingPlatform,
} from "@avoria/game-config";
import { FISHING_PHASE as PHASE, type FishingView } from "../bridge";
import { solveTwoBone } from "../rider-rig";

import { CaughtFish } from "./CaughtFish";

interface FishingRigProps {
  view: FishingView;
  yaw: { current: number };
  controls: CameraControls | null;
}

const SECTIONS = 12;
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);

function bindGrip(body: THREE.Object3D, side: "Left" | "Right") {
  const get = (joint: string) =>
    body.getObjectByName("mixamorig" + side + joint);
  const arm = get("Arm"),
    elbow = get("ForeArm"),
    wrist = get("Hand");
  const index = get("HandIndex1"),
    pinky = get("HandPinky1"),
    middle = get("HandMiddle1");
  if (!arm || !elbow || !wrist || !index || !pinky || !middle) return;
  const along = middle.position.clone().normalize();
  const across = index.position.clone().sub(pinky.position);
  const normal = new THREE.Vector3().crossVectors(across, along).normalize();
  across.crossVectors(along, normal);
  const basis = new THREE.Quaternion()
    .setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, along, normal))
    .invert();
  const sign = side === "Right" ? 1 : -1;
  const fingers = ["Index", "Middle", "Ring", "Pinky"].flatMap((digit) => {
    const axis = across.clone().multiplyScalar(sign);
    return [1, 2, 3].flatMap((joint) => {
      const bone = get("Hand" + digit + joint);
      if (!bone) return [];
      const rest = bone.quaternion.clone();
      const bent = rest
        .clone()
        .premultiply(
          new THREE.Quaternion().setFromAxisAngle(
            axis,
            joint === 2 ? 1.15 : 0.75,
          ),
        );
      axis.applyQuaternion(rest.clone().invert());
      return [{ bone, rest, bent }];
    });
  });
  return { arm, elbow, wrist, sign, basis, fingers };
}

export function FishingRig({ view, controls, yaw }: FishingRigProps) {
  const camera = useThree((state) => state.camera);
  const root = useRef<THREE.Group>(null);
  const bamboo = useRef<THREE.InstancedMesh>(null);
  const line = useRef<THREE.InstancedMesh>(null);
  const bobber = useRef<THREE.Group>(null);
  const ripple = useRef<THREE.Mesh>(null);
  const fish = useRef<THREE.Group>(null);
  const prize = useRef<THREE.Group>(null);
  const spray = useRef<THREE.InstancedMesh>(null);
  const [caught, setCaught] = useState(view.caught);
  const length = caught
    ? Math.min(1.04, 0.49 + 0.14 * Math.log2(1 + caught.weightKg))
    : 0;
  const motion = useMemo(() => {
    const hut = SERVICE_BUILDINGS.find((b) => b.code === view.poi);
    return {
      yaw: hut ? serviceBuildingFrame(hut).yaw + Math.PI : 0,
      meter: new THREE.Object3D(),
      grip: new THREE.Vector3(),
      tip: new THREE.Vector3(),
      end: new THREE.Vector3(),
      hand: new THREE.Vector3(),
      start: new THREE.Vector3(),
      next: new THREE.Vector3(),
      eye: new THREE.Vector3(),
      aim: new THREE.Vector3(),
      rotation: new THREE.Quaternion(),
      parent: new THREE.Quaternion(),
      hands: new Map<string, NonNullable<ReturnType<typeof bindGrip>>>(),
      time: 0,
      flight: 0,
      splash: 1,
      angle: 0.6,
      last: PHASE.IDLE as FishingView["phase"],
      near: 4,
      cameraKey: 0,
    };
  }, [view]);

  useLayoutEffect(
    () => () => {
      for (const hand of motion.hands.values())
        for (const { bone, rest } of hand.fingers) bone.quaternion.copy(rest);
      motion.hands.clear();
    },
    [motion],
  );

  useLayoutEffect(() => {
    if (!controls) return;
    const eye = controls.getPosition(new THREE.Vector3());
    const target = controls.getTarget(new THREE.Vector3());
    const enabled = controls.enabled;
    const previousFov =
      camera instanceof THREE.PerspectiveCamera ? camera.fov : undefined;
    motion.cameraKey = 0;
    controls.enabled = false;
    return () => {
      controls.enabled = enabled;
      if (
        camera instanceof THREE.PerspectiveCamera &&
        previousFov !== undefined
      ) {
        camera.fov = previousFov;
        camera.updateProjectionMatrix();
      }
      void controls.setLookAt(
        eye.x,
        eye.y,
        eye.z,
        target.x,
        target.y,
        target.z,
        false,
      );
      controls.update(0);
    };
  }, [controls, motion, camera]);

  function segment(
    batch: THREE.InstancedMesh,
    index: number,
    a: THREE.Vector3,
    b: THREE.Vector3,
    radius: number,
  ) {
    const { meter } = motion;
    meter.position.subVectors(b, a);
    meter.scale.set(radius, meter.position.length(), radius);
    meter.quaternion.setFromUnitVectors(UP, meter.position.normalize());
    meter.position.lerpVectors(a, b, 0.5);
    meter.updateMatrix();
    batch.setMatrixAt(index, meter.matrix);
  }

  useFrame(({ size }, dt) => {
    const rig = root.current;
    const body = rig?.parent;
    if (
      !rig ||
      !body ||
      !bobber.current ||
      !bamboo.current ||
      !line.current ||
      !ripple.current ||
      !fish.current
    )
      return;
    const { grip, tip, hand, start, end, next, eye, aim } = motion;
    if (caught !== view.caught) {
      setCaught(view.caught);
      motion.cameraKey = 0;
      motion.time = 0;
      return;
    }
    yaw.current = motion.yaw;
    body.rotation.set(0, motion.yaw, 0);
    body.updateWorldMatrix(true, false);
    const portrait = size.width < size.height;
    const cameraKey = size.width / size.height;
    if (controls && motion.cameraKey !== cameraKey) {
      motion.cameraKey = cameraKey;
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = caught ? (portrait ? 55 : 40) : portrait ? 63 : 49;
        camera.updateProjectionMatrix();
      }
      // Start the camera on the lake side of the hut even at the rear of the deck.
      const onDeck = (z: number) => {
        const p = body.localToWorld(next.set(0, 0, z));
        return isOnFishingPlatform(
          fromHanoiWorld({ x: p.x, y: p.z }),
          view.poi,
        );
      };
      motion.near = onDeck(4) ? 5.2 : 4;
      // Stay below the low crossbeam at the east hut.
      const east = view.poi === FISHING_CONFIG.eastPoi;
      const rear = east ? -1.18 : onDeck(-1.65) ? -1.55 : -1.25;
      eye.set(
        portrait ? -0.45 : -0.68,
        east ? 1.9 : portrait ? 2.14 : 2.28,
        rear,
      );
      aim.set(portrait ? -0.1 : -0.78, portrait ? -0.18 : 0.32, 4.4);
      if (caught) {
        eye.set(
          0,
          1.88,
          portrait ? Math.max(2.16, 0.52 + (length * 1.12) / cameraKey) : 2,
        );
        aim.set(portrait ? 0 : 0.46, portrait ? 0.94 : 1.2, 0);
      }
      body.localToWorld(eye);
      body.localToWorld(aim);
      void controls.setLookAt(eye.x, eye.y, eye.z, aim.x, aim.y, aim.z, false);
      controls.update(0);
    }
    const { phase, power, progress, tension } = view;
    const fighting = phase === PHASE.FIGHT || phase === PHASE.REELING;
    const bite = phase === PHASE.BITE || phase === PHASE.HOOKING;
    const wet = phase === PHASE.WAITING || bite || fighting;
    if (phase === PHASE.WAITING && motion.last !== phase) motion.flight = 0;
    if (phase === PHASE.BITE && phase !== motion.last) motion.splash = 0;
    motion.last = phase;
    motion.time += dt;
    const t = motion.time;
    motion.flight = Math.min(1, motion.flight + dt / 0.62);
    const fly = phase === PHASE.WAITING ? motion.flight : 1;
    const strain = fighting ? tension : 0;
    const angle = fighting
      ? 0.42 + strain * 0.44
      : bite
        ? 0.36
        : wet
          ? 0.4
          : 0.57 + power * 0.29;
    motion.angle = THREE.MathUtils.damp(motion.angle, angle, 10, dt);
    grip.set(-0.04, 1.01 + 0.14 * Math.sin(motion.angle), 0.31);
    // Align the knuckles with the rod, then solve each elbow from its own preset.
    const sin = Math.sin(motion.angle),
      cos = Math.cos(motion.angle);
    // Keep tall dorsal fins below the avatar's face on larger catches.
    const height =
      1.15 -
      Math.max(0, length - 0.68) * 0.26 -
      0.7 * Math.pow(Math.max(0, 1 - t / 0.55), 2) +
      0.008 * Math.sin(t * 4);
    for (const side of ["Right", "Left"] as const) {
      const bound = motion.hands.get(side) ?? bindGrip(body, side);
      if (!bound) continue;
      motion.hands.set(side, bound);
      const { arm, elbow, wrist, sign, basis, fingers } = bound;
      const offset = side === "Right" ? 0.05 : 0.2;
      hand.set(
        grip.x - sign * 0.035,
        grip.y + sin * offset + cos * 0.07,
        grip.z + cos * offset - sin * 0.07,
      );
      if (caught)
        hand.set(-sign * length * 0.21, height - 0.098 * length, 0.38);
      solveTwoBone(arm, elbow, wrist, body.localToWorld(hand));
      motion.rotation
        .setFromAxisAngle(UP, motion.yaw + Math.PI / 2)
        .multiply(
          motion.parent.setFromAxisAngle(
            Z_AXIS,
            caught ? Math.PI / 2 : Math.PI - motion.angle,
          ),
        )
        .multiply(basis);
      wrist.quaternion.copy(
        elbow
          .getWorldQuaternion(motion.parent)
          .invert()
          .multiply(motion.rotation),
      );
      for (const { bone, bent, rest } of fingers)
        bone.quaternion.copy(rest).slerp(bent, caught ? 0.3 : 1);
    }
    bamboo.current.visible = !caught;
    if (caught && prize.current) {
      prize.current.position.set(0.03, height, 0.45);
      prize.current.rotation.set(
        0,
        0.07 * Math.sin(t * 7),
        0.04 * Math.sin(t * 5),
      );
      bobber.current.visible =
        line.current.visible =
        ripple.current.visible =
        fish.current.visible =
          false;
      if (spray.current) spray.current.visible = false;
      return;
    }
    tip.copy(grip);
    for (let i = 0; i < SECTIONS; i++) {
      const u = i / SECTIONS;
      const pitch = motion.angle - u * u * (0.26 + strain * 1.5);
      next.set(
        tip.x,
        tip.y + 0.19 * Math.sin(pitch),
        tip.z + 0.19 * Math.cos(pitch),
      );
      segment(bamboo.current, i, tip, next, 0.024 - u * 0.015);
      tip.copy(next);
    }
    bamboo.current.instanceMatrix.needsUpdate = true;
    const water = HANOI_SURFACE.water - body.position.y;
    const swing = fighting ? Math.sin(t * 5) * (1 - progress) : 0;
    end.set(
      swing,
      water +
        0.09 +
        Math.sin(t * 3) * 0.035 -
        (bite ? 0.14 + Math.sin(t * 20) * 0.09 : 0),
      THREE.MathUtils.lerp(8 + power * 8, motion.near, fighting ? progress : 0),
    );
    end.lerp(tip, 1 - fly);
    end.y += 6 * fly * (1 - fly);
    bobber.current.visible = wet;
    bobber.current.position.copy(end);
    ripple.current.visible = wet && fly === 1;
    ripple.current.position.set(end.x, water + 0.035, end.z);
    ripple.current.scale.setScalar(0.3 + ((t * (bite ? 2 : 0.65)) % 0.65));
    line.current.visible = wet;
    fish.current.visible = wet && fly === 1;
    const circle = phase === PHASE.WAITING ? 0.7 : 0;
    fish.current.position.set(
      end.x + circle * Math.sin(t * 2),
      water + 0.02,
      end.z + circle * Math.cos(t * 2),
    );
    fish.current.rotation.y =
      t * 2 * Number(phase === PHASE.WAITING) +
      (fighting ? Math.sin(t * 9) : 0);
    if (spray.current) {
      const age = (motion.splash += dt);
      spray.current.visible = age < 0.5;
      if (spray.current.visible) {
        const { meter } = motion;
        for (let i = 0; i < spray.current.count; i++) {
          const r = age * (1 + (i % 3) * 0.4);
          meter.position.set(
            end.x + r * Math.cos(i * 2.4),
            water + age * (1.7 + (i % 4) * 0.25 - 4.9 * age),
            end.z + r * Math.sin(i * 2.4),
          );
          meter.rotation.set(0, 0, 0);
          meter.scale.setScalar(0.06 * (1 - age * 2));
          meter.updateMatrix();
          spray.current.setMatrixAt(i, meter.matrix);
        }
        spray.current.instanceMatrix.needsUpdate = true;
      }
    }
    if (!line.current.visible) return;
    start.copy(tip);
    for (let i = 1; i <= SECTIONS; i++) {
      const u = i / SECTIONS;
      next.lerpVectors(tip, end, u);
      next.y -= u * (1 - u) * (fighting ? 0.12 : 1.1);
      segment(line.current, i - 1, start, next, 0.007);
      start.copy(next);
    }
    line.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <group ref={root} name="lake-fishing">
      <instancedMesh
        ref={bamboo}
        args={[undefined, undefined, SECTIONS]}
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.94, 1, 1, 8]} />
        <meshStandardMaterial color="#e8ad50" />
      </instancedMesh>
      <instancedMesh
        ref={line}
        args={[undefined, undefined, SECTIONS]}
        frustumCulled={false}
      >
        <cylinderGeometry args={[1, 1, 1, 5]} />
        <meshBasicMaterial color="#fff3cb" />
      </instancedMesh>
      <group ref={bobber}>
        <mesh scale={[0.12, 0.2, 0.12]}>
          <sphereGeometry args={[1, 16, 12]} />
          <meshBasicMaterial color="#fe4926" />
        </mesh>
        <mesh>
          <cylinderGeometry args={[0.125, 0.125, 0.085, 16]} />
          <meshBasicMaterial color="#fff4ca" />
        </mesh>
      </group>
      <mesh ref={ripple} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.93, 1, 40]} />
        <meshBasicMaterial
          color="#e4fff6"
          transparent
          opacity={0.75}
          depthWrite={false}
        />
      </mesh>
      <instancedMesh
        ref={spray}
        args={[undefined, undefined, 16]}
        frustumCulled={false}
      >
        <sphereGeometry args={[1, 6, 4]} />
        <meshBasicMaterial color="#d4faff" />
      </instancedMesh>
      <group ref={fish}>
        <mesh scale={[0.43, 0.012, 0.15]} renderOrder={2}>
          <sphereGeometry args={[1, 16, 8]} />
          <meshBasicMaterial
            color="#103634"
            transparent
            opacity={0.56}
            depthWrite={false}
          />
        </mesh>
        <mesh
          position-x={-0.43}
          rotation-z={-Math.PI / 2}
          scale-x={0.07}
          renderOrder={2}
        >
          <coneGeometry args={[0.16, 0.22, 6]} />
          <meshBasicMaterial
            color="#103634"
            transparent
            opacity={0.5}
            depthWrite={false}
          />
        </mesh>
      </group>
      {caught && (
        <group ref={prize} scale={length}>
          <CaughtFish key={caught.code} fish={caught} />
        </group>
      )}
    </group>
  );
}
