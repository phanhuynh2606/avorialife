import { useFrame, useThree } from "@react-three/fiber";
import type CameraControls from "camera-controls";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three/webgpu";
import {
  HANOI_SURFACE,
  SERVICE_BUILDINGS,
  serviceBuildingFrame,
  fromHanoiWorld,
  isOnFishingPlatform,
} from "@avoria/game-config";
import { FISHING_PHASE as PHASE, type FishingView } from "../bridge";
import { solveTwoBone } from "../rider-rig";

interface FishingRigProps {
  view: FishingView;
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

export function FishingRig({ view, controls }: FishingRigProps) {
  const camera = useThree((state) => state.camera);
  const root = useRef<THREE.Group>(null);
  const bamboo = useRef<THREE.InstancedMesh>(null);
  const line = useRef<THREE.InstancedMesh>(null);
  const bobber = useRef<THREE.Group>(null);
  const ripple = useRef<THREE.Mesh>(null);
  const fish = useRef<THREE.Group>(null);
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
      lift: 0,
      angle: 0.6,
      last: PHASE.IDLE as FishingView["phase"],
      near: 4,
      cameraKey: "",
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
    motion.cameraKey = "";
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
    body.rotation.set(0, motion.yaw, 0);
    body.updateWorldMatrix(true, false);
    const portrait = size.width < size.height;
    const cameraKey = portrait ? "portrait" : "landscape";
    if (controls && motion.cameraKey !== cameraKey) {
      motion.cameraKey = cameraKey;
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = portrait ? 63 : 49;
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
      const rear = onDeck(-1.65) ? -1.9 : -1.25;
      eye.set(portrait ? -0.48 : -0.95, portrait ? 1.93 : 2.04, rear);
      aim.set(portrait ? -0.1 : -0.95, portrait ? -0.18 : 0.37, 4.4);
      body.localToWorld(eye);
      body.localToWorld(aim);
      void controls.setLookAt(eye.x, eye.y, eye.z, aim.x, aim.y, aim.z, false);
      controls.update(0);
    }
    const { phase, power, progress, tension, landed } = view;
    const fighting = phase === PHASE.FIGHT;
    const bite = phase === PHASE.BITE || phase === PHASE.HOOKING;
    const wet = phase === PHASE.WAITING || bite || fighting;
    if (phase === PHASE.WAITING && motion.last !== phase) motion.flight = 0;
    motion.last = phase;
    motion.time += dt;
    const t = motion.time;
    motion.flight = Math.min(1, motion.flight + dt / 0.62);
    const fly = phase === PHASE.WAITING ? motion.flight : 1;
    const strain = fighting ? tension : 0;
    const angle = fighting
      ? 0.42 + strain * 0.44
      : bite
        ? 0.24
        : wet
          ? 0.32
          : 0.57 + power * 0.29;
    motion.angle = THREE.MathUtils.damp(motion.angle, angle, 10, dt);
    grip.set(-0.04, 1.01 + 0.14 * Math.sin(motion.angle), 0.31);
    // Align the knuckles with the rod, then solve each elbow from its own preset.
    const sin = Math.sin(motion.angle),
      cos = Math.cos(motion.angle);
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
      solveTwoBone(arm, elbow, wrist, body.localToWorld(hand));
      motion.rotation
        .setFromAxisAngle(UP, motion.yaw + Math.PI / 2)
        .multiply(
          motion.parent.setFromAxisAngle(Z_AXIS, Math.PI - motion.angle),
        )
        .multiply(basis);
      wrist.quaternion.copy(
        elbow
          .getWorldQuaternion(motion.parent)
          .invert()
          .multiply(motion.rotation),
      );
      for (const { bone, bent } of fingers) bone.quaternion.copy(bent);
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
      THREE.MathUtils.lerp(
        8 + power * 8,
        motion.near,
        fighting || landed ? progress : 0,
      ),
    );
    end.lerp(tip, 1 - fly);
    end.y += 6 * fly * (1 - fly);
    bobber.current.visible = wet;
    bobber.current.position.copy(end);
    ripple.current.visible = wet && fly === 1;
    ripple.current.position.set(end.x, water + 0.035, end.z);
    ripple.current.scale.setScalar(0.3 + ((t * (bite ? 2 : 0.65)) % 0.65));
    line.current.visible = wet || landed;
    fish.current.visible = fighting || landed;
    motion.lift = landed ? Math.min(1, motion.lift + dt / 0.6) : 0;
    if (landed) {
      end.lerp(next.set(-0.25, portrait ? 1.55 : 1.32, 1.7), motion.lift);
      end.y += Math.sin(motion.lift * Math.PI) * 0.8;
    }
    fish.current.position.copy(end);
    fish.current.position.y += landed ? 0 : 0.14 * Math.sin(t * 9);
    fish.current.rotation.set(
      0,
      swing,
      landed ? Math.PI / 2 + Math.sin(t * 7) * 0.15 : Math.sin(t * 14) * 0.35,
    );
    if (landed) end.y += 0.31;
    if (!line.current.visible) return;
    start.copy(tip);
    for (let i = 1; i <= SECTIONS; i++) {
      const u = i / SECTIONS;
      next.lerpVectors(tip, end, u);
      next.y -= u * (1 - u) * (fighting || landed ? 0.12 : 1.1);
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
      <group ref={fish}>
        <mesh scale={[0.32, 0.14, 0.1]}>
          <sphereGeometry args={[1, 16, 10]} />
          <meshStandardMaterial color="#a5c7bd" roughness={0.36} />
        </mesh>
        <mesh position={[-0.05, 0.12, 0]} rotation-z={0.42} scale-z={0.2}>
          <coneGeometry args={[0.105, 0.15, 5]} />
          <meshStandardMaterial color="#dd9958" />
        </mesh>
        <mesh
          position={[0.035, -0.025, -0.09]}
          rotation-z={0.95}
          scale-z={0.22}
        >
          <coneGeometry args={[0.06, 0.16, 6]} />
          <meshStandardMaterial color="#e8ab73" />
        </mesh>
        <mesh position-x={-0.34} rotation-z={-Math.PI / 2} scale-z={0.32}>
          <coneGeometry args={[0.17, 0.24, 6]} />
          <meshStandardMaterial color="#d88949" />
        </mesh>
        <mesh position={[0.19, 0.04, -0.082]}>
          <sphereGeometry args={[0.026, 8, 6]} />
          <meshBasicMaterial color="#241b17" />
        </mesh>
      </group>
    </group>
  );
}
