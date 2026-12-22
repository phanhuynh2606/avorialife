import { FARM_ANIMAL_MODELS } from "@avoria/assets-manifest";
import { SHIBA_PET_SPECIES } from "@avoria/game-config";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  AnimationMixer,
  Box3,
  InstancedMesh,
  LoopOnce,
  Matrix4,
  Quaternion,
  Vector3,
  type Group,
  type AnimationAction,
  type Mesh,
  type Object3D,
  type SkinnedMesh,
} from "three";
import type { Walker } from "./farm/herd-walk";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { useDispose } from "./hooks/use-dispose";
import { petStrideClip } from "./pet-stride";
import { usePrecompiled } from "./hooks/use-precompiled";
import { PetAccessoryMesh } from "./PetAccessoryMesh";

export type AnimalSpecies = keyof typeof FARM_ANIMAL_MODELS;
export type FarmAnimalAction = "idle" | "walk" | "run" | "eat" | "sleep";

export const isFarmAnimalSpecies = (value: string): value is AnimalSpecies =>
  Object.hasOwn(FARM_ANIMAL_MODELS, value);

const HEIGHT: Record<AnimalSpecies, number> = {
  CHICKEN: 0.47,
  DUCK: 0.41,
  COW: 1.24,
  PIG: 0.66,
  DOG: 0.51,
};
const CLIPS = {
  COW: { idle: "cattle_idle01", walk: "cattle_Fwalk", eat: "cow_eat" },
  PIG: { idle: "cattle_idle01", walk: "cattle_Fwalk", eat: "dog_chigouliang" },
  DOG: {
    idle: "dog_idle1",
    walk: "dog_walk",
    run: "dog_run",
    eat: "dog_chigouliang",
    sleep: "cat_shuijiao",
  },
} satisfies Partial<
  Record<AnimalSpecies, Partial<Record<FarmAnimalAction, string>>>
>;
const BIRD_RIGS = {
  CHICKEN: {
    torso: "Bone_006",
    neck: "Bone_025",
    head: "Bone_026",
    hips: ["Bone_016", "Bone_021"],
    knees: ["Bone_015", "Bone_020"],
    peck: [0.75, 1.55, 0.4],
  },
  DUCK: {
    torso: "Bone_003",
    neck: "Bone_042",
    head: "Bone_038",
    hips: ["Bone_011", "Bone_007"],
    knees: ["Bone_010", "Bone_006"],
    peck: [0.6, 1.42, 0.34],
  },
} as const;
const SLEEP_HEAD: Partial<Record<AnimalSpecies, { neck: string; head: string }>> = {
  COW: { neck: "neck1", head: "head" },
  PIG: { neck: "neck1", head: "head" },
};
const worldPosition = new Vector3();
const bindBounds = new WeakMap<Object3D, Box3>();

export interface FarmAnimalPlacement {
  /** Con đang đi dạo: vị trí, hướng và động tác đọc từ đây mỗi khung hình. */
  walker?: Walker;
  at: [number, number, number];
  turn: number;
  scale?: number;
}

interface FarmAnimalProps extends Omit<FarmAnimalPlacement, "turn"> {
  species: AnimalSpecies;
  turn?: number;
  action?: FarmAnimalAction;
  phase?: number;
  pace?: number;
  playbackRate?: RefObject<number>;
  accessory?: string | null;
}

export function FarmAnimal({
  species,
  at,
  turn = 0,
  scale: growth = 1,
  action = "idle",
  phase = 0,
  pace = 0,
  playbackRate,
  accessory,
  walker,
}: FarmAnimalProps) {
  const [walking, setWalking] = useState(walker?.mode);
  if (walker) action = walking ?? "idle";
  const { scene, animations } = useGLTF(FARM_ANIMAL_MODELS[species]);
  const root = useRef<Group>(null);
  const age = useRef(0);
  const activeClip = useRef<AnimationAction | null>(null);
  const [model, scale, offset] = useMemo(() => {
    const { scale, offset } = fitAnimal(scene, species);
    return [clone(scene), scale, offset] as const;
  }, [scene, species]);
  // Shiba loads independently in the clinic, like AnimatedPet. Keep herd swaps synchronous.
  const ready = usePrecompiled(species === "DOG" ? model : null);
  const mixer = useMemo(
    () => (animations.length ? new AnimationMixer(model) : null),
    [animations, model],
  );
  useDispose(model, (copy) => {
    copy.traverse((object) => {
      const mesh = object as SkinnedMesh;
      if (mesh.isSkinnedMesh) mesh.skeleton.dispose();
      // Báo renderer giải phóng render object & uniform buffer của bản clone mà không huỷ tài nguyên cache dùng chung.
      if ((object as Mesh).isMesh) (object as Object3D & { dispose?: () => void }).dispose?.();
    });
  });
  const dozeRig = useMemo(() => {
    const bones = SLEEP_HEAD[species];
    if (!bones) return null;
    model.updateMatrixWorld(true);
    return { neck: pitchJoint(model, bones.neck), head: pitchJoint(model, bones.head) };
  }, [model, species]);
  const rig = useMemo(() => {
    if (species !== "CHICKEN" && species !== "DUCK") return null;
    const { torso, neck, head, hips, knees, peck } = BIRD_RIGS[species];
    model.updateMatrixWorld(true);
    return {
      torso: pitchJoint(model, torso),
      neck: pitchJoint(model, neck),
      head: pitchJoint(model, head),
      hips: hips.map((name) => pitchJoint(model, name)),
      knees: knees.map((name) => pitchJoint(model, name)),
      peck,
    };
  }, [model, species]);
  const clips: Partial<Record<FarmAnimalAction, string>> | undefined =
    species in CLIPS ? CLIPS[species as keyof typeof CLIPS] : undefined;

  useEffect(() => {
    if (!mixer || !clips) return;
    const requested = pace ? "walk" : action === "run" && !clips.run ? "walk" : action;
    const mode = clips[requested] ? requested : "idle";
    const name = clips[mode];
    const clip = animations.find((candidate) => candidate.name === name);
    if (!clip) return;
    const playback = mixer.clipAction(playbackRate ? petStrideClip(clip) : clip).reset().play();
    activeClip.current = playback;
    if (mode === "sleep" || mode === "eat") {
      playback.setLoop(LoopOnce, 1);
      playback.clampWhenFinished = true;
    }
    if (pace) playback.timeScale = 0.72;
    if (phase) playback.time = phase % clip.duration;
    if (mode === "sleep") playback.time = clip.duration * 0.9;
    mixer.update(0);
    return () => {
      activeClip.current = null;
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
    };
  }, [action, animations, clips, mixer, model, pace, phase, playbackRate]);

  useFrame(({ camera }, dt) => {
    if (
      !root.current ||
      camera.position.distanceToSquared(
        root.current.getWorldPosition(worldPosition),
      ) >
        28 ** 2
    )
      return;
    age.current += Math.min(dt, 0.05);
    const t = age.current + phase;
    const dozing = action === "sleep" && !clips?.sleep;
    // thở chậm khi ngủ; mixer đứng yên để giữ dáng, chỉ cổ/đầu gục xuống
    root.current.scale.y = dozing ? 1 + 0.025 * Math.sin(t * 1.7) : 1;
    if (pace) {
      const angle = t * 0.65 + turn;
      root.current.position.set(
        at[0] + pace * Math.sin(angle),
        at[1],
        at[2] + pace * Math.cos(angle),
      );
      root.current.rotation.y = angle + Math.PI / 2;
    }
    if (walker) {
      root.current.position.set(walker.x, at[1], walker.z);
      root.current.rotation.y = walker.yaw;
      if (walker.mode !== walking) setWalking(walker.mode);
    }
    if (activeClip.current && playbackRate && (action === "walk" || action === "run")) {
      activeClip.current.timeScale = playbackRate.current;
    }
    if (!dozing) mixer?.update(playbackRate ? dt : Math.min(dt, 0.05));
    if (dozing && dozeRig) {
      dozeRig.neck?.(0.45);
      dozeRig.head?.(0.3 + 0.03 * Math.sin(t * 1.7));
    }
    if (!rig) return;
    if (dozing) {
      // gà vịt ngủ: rụt cổ, đầu cúi, chân gập (thân đã hạ)
      rig.torso?.(0.1);
      rig.neck?.(-0.5);
      rig.head?.(0.6);
      rig.hips.forEach((hip) => hip?.(0));
      rig.knees.forEach((knee) => knee?.(0));
      return;
    }
    const stepping = pace > 0 || action === "walk";
    const step = stepping ? Math.sin(t * (species === "DUCK" ? 9 : 12)) : 0;
    const peck = action === "eat" ? Math.max(0, Math.sin(t * 7)) ** 2 : 0;
    rig.torso?.(peck * rig.peck[0]);
    rig.neck?.(
      peck * rig.peck[1] +
        Math.sin(t * (stepping ? 9 : 2)) * (stepping ? 0.14 : 0.05),
    );
    rig.head?.(peck * rig.peck[2]);
    rig.hips[0]?.(step * 0.32);
    rig.hips[1]?.(-step * 0.32);
    rig.knees[0]?.(-Math.max(0, step) * 0.38);
    rig.knees[1]?.(-Math.max(0, -step) * 0.38);
  });

  // Các clip xuất sẵn có đáy khác bind pose, rõ nhất khi chó nằm nghiêng.
  const groundShift =
    species === "DOG"
      ? action === "sleep"
        ? -0.04
        : 0.024
      : species === "COW"
        ? -0.045
        : species === "PIG"
          ? 0.01
          : 0;
  return (
    <group
      ref={root}
      visible={ready}
      position={at}
      rotation-y={turn}
      dispose={null}
      name={`farm-animal-${species.toLowerCase()}`}
    >
      <primitive
        object={model}
        position={[
          offset.x * growth,
          (offset.y + groundShift) * growth,
          offset.z * growth,
        ]}
        scale={scale * growth}
      />
      {species === "DOG" && accessory && (
        <PetAccessoryMesh code={accessory} species={SHIBA_PET_SPECIES} source={scene}
          model={model} modelScale={scale} modelOffset={offset} />
      )}
    </group>
  );
}

/** Đàn ở xa dùng chung hình và vật liệu ở bind pose, không tạo skeleton hoặc vẽ bóng lượt riêng. */
export function FarmAnimalBatch({
  species,
  placements,
  capacity,
}: {
  species: AnimalSpecies;
  placements: FarmAnimalPlacement[];
  capacity: number;
  sleeping?: boolean;
}) {
  const { scene } = useGLTF(FARM_ANIMAL_MODELS[species]);
  const meshes = useMemo(() => {
    const { scale, offset } = fitAnimal(scene, species);
    const transform = new Matrix4()
      .makeScale(scale, scale, scale)
      .setPosition(offset);
    const result: { batch: InstancedMesh; local: Matrix4 }[] = [];
    scene.updateMatrixWorld(true);
    scene.traverse((object) => {
      const source = object as Mesh;
      if (!source.isMesh) return;
      const local = transform.clone().multiply(source.matrixWorld);
      const batch = new InstancedMesh(
        source.geometry,
        source.material,
        capacity,
      );
      batch.name = `farm-animal-batch-${species.toLowerCase()}`;
      batch.receiveShadow = true;
      batch.count = 0;
      result.push({ batch, local });
    });
    return result;
  }, [scene, species, capacity]);

  const place = useCallback(() => {
    const matrix = new Matrix4();
    const growthVec = new Vector3();
    for (const { batch, local } of meshes) {
      batch.count = placements.length;
      placements.forEach(({ at, turn, scale: growth = 1, walker }, i) => {
        matrix
          .makeRotationY(walker?.yaw ?? turn)
          .scale(growthVec.setScalar(growth))
          .setPosition(walker?.x ?? at[0], at[1], walker?.z ?? at[2])
          .multiply(local);
        batch.setMatrixAt(i, matrix);
      });
      batch.instanceMatrix.needsUpdate = true;
      batch.computeBoundingSphere();
    }
  }, [meshes, placements]);
  useLayoutEffect(place, [place]);
  const moving = placements.some(({ walker }) => walker);
  useFrame(() => {
    if (moving) place();
  });
  useDispose(meshes, (entries) =>
    entries.forEach(({ batch }) => batch.dispose()),
  );
  return (
    <>
      {meshes.map(({ batch }) => (
        <primitive key={batch.uuid} object={batch} dispose={null} />
      ))}
    </>
  );
}

function fitAnimal(scene: Object3D, species: AnimalSpecies) {
  let bounds = bindBounds.get(scene);
  if (!bounds) {
    bounds = new Box3().setFromObject(scene, true);
    scene.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const skinned = mesh as SkinnedMesh;
      if (skinned.isSkinnedMesh) {
        skinned.computeBoundingSphere();
        // Giữ frustum culling và chừa chỗ cho đầu/chân khi rời tư thế gốc.
        if (skinned.boundingSphere) skinned.boundingSphere.radius *= 1.4;
      }
    });
    bindBounds.set(scene, bounds);
  }
  const center = bounds.getCenter(new Vector3());
  const scale = HEIGHT[species] / bounds.getSize(new Vector3()).y;
  return {
    scale,
    offset: new Vector3(
      -center.x * scale,
      -bounds.min.y * scale,
      -center.z * scale,
    ),
  };
}

function pitchJoint(model: Object3D, name: string) {
  const joint = model.getObjectByName(name);
  if (!joint) return null;
  const rest = joint.quaternion.clone();
  const axis = new Vector3(1, 0, 0).applyQuaternion(
    joint.getWorldQuaternion(new Quaternion()).invert(),
  );
  const delta = new Quaternion();
  return (angle: number) => {
    joint.quaternion.copy(rest).multiply(delta.setFromAxisAngle(axis, angle));
  };
}
