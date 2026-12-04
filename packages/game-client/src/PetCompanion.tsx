import { PET_MODELS } from "@avoria/assets-manifest";
import {
  isPetSpecies,
  SHIBA_PET_SPECIES,
  type PetSpecies,
} from "@avoria/game-config";
import { useAnimations, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import {
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import * as THREE from "three/webgpu";
import { citySurfaceHeight } from "./city-surface";
import { FarmAnimal } from "./FarmAnimal";
import { useDispose } from "./hooks/use-dispose";
import { usePrecompiled } from "./hooks/use-precompiled";
import { namePlate } from "./npcs";

// Cài đặt "Hiện tên thú cưng" (Hud gửi qua bridge → GameCanvas gọi setPetNamesShown)
let petNamesShown = true;
const petNameSubs = new Set<() => void>();
export function setPetNamesShown(show: boolean) {
  if (show === petNamesShown) return;
  petNamesShown = show;
  petNameSubs.forEach((fn) => fn());
}
const usePetNamesShown = () =>
  useSyncExternalStore(
    (fn) => (petNameSubs.add(fn), () => petNameSubs.delete(fn)),
    () => petNamesShown,
  );

/** Tỉ lệ model đổi dần (~1 giây) khi thú cưng lớn lên, không nhảy cóc. */
export function Grow({ scale = 1, children }: { scale?: number; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g || Math.abs(g.scale.x - scale) < 0.001) return;
    g.scale.setScalar(THREE.MathUtils.damp(g.scale.x, scale, 4, dt));
  });
  return (
    <group ref={ref} scale={scale}>
      {children}
    </group>
  );
}

// Đỉnh model gốc cao ~0,55 m (Shiba 0,51); nhãn đặt trên đầu theo tỉ lệ hiện tại
const LABEL_BASE_Y = 0.55;
const LABEL_GAP = 0.28;

export function PetLabel({ name, sub, scale = 1 }: { name: string; sub: string; scale?: number }) {
  const shown = usePetNamesShown();
  const plate = useMemo(() => {
    const s = namePlate(name, sub);
    s.scale.multiplyScalar(0.55);
    return s;
  }, [name, sub]);
  useDispose(plate, () => {
    plate.material.map?.dispose();
    plate.material.dispose();
  });
  if (!shown) return null;
  return <primitive object={plate} position={[0, LABEL_BASE_Y * scale + LABEL_GAP, 0]} />;
}

/** Dòng phụ dưới tên: bậc thân tối đa hiện "Bạn thân của {chủ}". */
export const bestieLine = (bestie?: boolean | null, owner?: string | null) =>
  bestie ? (owner ? `Bạn thân của ${owner}` : "Bạn thân") : "";

const PET_CLIPS = {
  tabby_cat: { idle: "cat_idle1", walk: "cat_walk", run: "cat_run" },
  corgi: { idle: "dog_idle1", walk: "dog_walk", run: "dog_run" },
  white_rabbit: {
    idle: "rabbit_ANIM_Rabbit_IdleAlertLookAround",
    walk: "rabbit_ANIM_Rabbit_Gallop",
    run: "rabbit_ANIM_Rabbit_Gallop",
  },
} as const;

type PetMotion = keyof (typeof PET_CLIPS)["corgi"];

interface PetMeshProps {
  species: PetSpecies;
  motion?: PetMotion;
}

function PetMesh({ species, motion = "idle" }: PetMeshProps) {
  return (
    <Suspense fallback={null}>
      {species === SHIBA_PET_SPECIES ? (
        <FarmAnimal
          species="DOG"
          at={[0, 0, 0]}
          action={motion === "idle" ? "idle" : "walk"}
        />
      ) : (
        <AnimatedPet species={species} motion={motion} />
      )}
    </Suspense>
  );
}

interface AnimatedPetProps {
  species: keyof typeof PET_MODELS;
  motion: PetMotion;
}

function AnimatedPet({ species, motion }: AnimatedPetProps) {
  const { scene, animations } = useGLTF(PET_MODELS[species]);
  const model = useMemo(() => {
    const copy = clone(scene);
    copy.updateMatrixWorld(true);
    copy.traverse((object) => {
      if (object instanceof THREE.SkinnedMesh) {
        object.castShadow = true;
        object.receiveShadow = true;
        object.computeBoundingSphere();
        if (object.boundingSphere) object.boundingSphere.radius *= 1.4;
      }
    });
    return copy;
  }, [scene]);
  const { actions } = useAnimations(animations, model);
  const clip = PET_CLIPS[species][motion];

  useDispose(model, (copy) => {
    copy.traverse((object) => {
      if (object instanceof THREE.SkinnedMesh) object.skeleton.dispose();
    });
  });

  useEffect(() => {
    const action = actions[clip];
    if (!action) return;
    action.reset().fadeIn(0.15).play();
    return () => {
      action.fadeOut(0.15);
    };
  }, [actions, clip]);

  const ready = usePrecompiled(model);
  return <group visible={ready}><primitive object={model} dispose={null} /></group>;
}

interface HomePetsProps {
  pets: readonly { id: string; species: string; name: string; scale?: number; bestie?: boolean }[];
  ownerName?: string | null;
}

export function HomePets({ pets, ownerName }: HomePetsProps) {
  return (
    <group position={[-4.3, 0, 17.4]}>
      {pets.map(
        (pet, i) =>
          isPetSpecies(pet.species) && (
            <group
              key={pet.id}
              name={pet.name}
              position={[-i * 0.72, 0, (i % 2) * 0.45]}
              rotation-y={0.7 - i * 0.5}
            >
              <Grow scale={pet.scale}>
                <PetMesh species={pet.species} />
              </Grow>
              <PetLabel name={pet.name} sub={bestieLine(pet.bestie, ownerName)} scale={pet.scale} />
            </group>
          ),
      )}
    </group>
  );
}

interface PetCompanionProps {
  species: string;
  name?: string | null;
  owner: RefObject<THREE.Group | null>;
  scale?: number | null;
  bestie?: boolean | null;
  ownerName?: string | null;
}

export function PetCompanion({ species, name, owner, scale, bestie, ownerName }: PetCompanionProps) {
  const root = useRef<THREE.Group>(null);
  const initialized = useRef(false);
  const [motion, setMotion] = useState<PetMotion>("idle");
  const target = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dt) => {
    const avatar = owner.current;
    const pet = root.current;
    if (!avatar || !pet) return;
    const yaw = avatar.rotation.y;
    const { x, z } = avatar.position;
    target.set(x - Math.sin(yaw), 0, z - Math.cos(yaw));
    target.y = citySurfaceHeight(target.x, target.z);
    const distance = pet.position.distanceTo(target);
    const moving = initialized.current && distance > 0.08 && distance <= 5;
    if (!initialized.current || distance > 5) {
      pet.position.copy(target);
      pet.rotation.y = yaw;
      initialized.current = true;
    } else {
      const blend = 1 - Math.exp(-11 * dt);
      const dx = target.x - pet.position.x;
      const dz = target.z - pet.position.z;
      const facing = distance > 0.08 ? Math.atan2(dx, dz) : yaw;
      const turn = facing - pet.rotation.y;
      pet.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * blend;
      pet.position.lerp(target, blend);
    }
    const nextMotion = moving ? (distance > 0.65 ? "run" : "walk") : "idle";
    if (nextMotion !== motion) setMotion(nextMotion);
  });
  if (!isPetSpecies(species)) return null;
  return (
    <group ref={root} name={name ?? species}>
      <Grow scale={scale ?? 1}>
        <PetMesh key={species} species={species} motion={motion} />
      </Grow>
      {name && <PetLabel name={name} sub={bestieLine(bestie, ownerName)} scale={scale ?? 1} />}
    </group>
  );
}
