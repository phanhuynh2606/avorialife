import { TakingPhoto } from "./PhotoMode";
import { PET_MODELS } from "@avoria/assets-manifest";
import {
  getPetGait,
  isPetSpecies,
  PET_TRICK,
  PET_LOCOMOTION,
  SHIBA_PET_SPECIES,
  type PetGait,
  type PetSpecies,
} from "@avoria/game-config";
import { Html, useAnimations, useGLTF } from "@react-three/drei";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import {
  Suspense,
  useEffect,
  useId,
  useContext,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import * as THREE from "three/webgpu";
import { playSfx, playSound } from "./audio/sfx";
import type { GameBridge } from "./bridge";
import { citySurfaceHeight } from "./city-surface";
import { setDynamicGroup } from "./dynamic-colliders";
import { useFarmHover } from "./farm/FarmLabels";
import { FARM } from "./farm";
import { FarmAnimal } from "./FarmAnimal";
import { useDispose } from "./hooks/use-dispose";
import { usePrecompiled } from "./hooks/use-precompiled";
import { namePlate } from "./npcs";
import { PetAccessoryMesh } from "./PetAccessoryMesh";
import { petStrideClip } from "./pet-stride";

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
  const initialScale = useRef(scale);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g || Math.abs(g.scale.x - scale) < 0.001) return;
    g.scale.setScalar(THREE.MathUtils.damp(g.scale.x, scale, 4, dt));
  });
  return (
    <group ref={ref} scale={initialScale.current}>
      {children}
    </group>
  );
}

// Đỉnh model gốc cao ~0,55 m (Shiba 0,51); nhãn đặt trên đầu theo tỉ lệ hiện tại
const LABEL_BASE_Y = 0.55;
const LABEL_GAP = 0.28;
const HOLD_MS = 520;

export interface PetReaction {
  petId: string;
  fed: boolean;
  trick?: string;
}

const HAPPY = new THREE.AnimationClip("happy", 0.9, [
  new THREE.NumberKeyframeTrack(".position[y]", [0, 0.22, 0.46, 0.67, 0.9], [0, 0.16, 0, 0.10, 0], THREE.InterpolateSmooth),
  new THREE.NumberKeyframeTrack(".rotation[z]", [0, 0.22, 0.46, 0.67, 0.9], [0, -0.13, 0, 0.1, 0], THREE.InterpolateSmooth),
]);
const TRICK_CLIPS = {
  [PET_TRICK.SIT]: new THREE.AnimationClip(PET_TRICK.SIT, 1.1, [
    new THREE.NumberKeyframeTrack(".rotation[x]", [0, 0.24, 0.84, 1.1], [0, -0.55, -0.55, 0]),
    new THREE.NumberKeyframeTrack(".position[y]", [0, 0.24, 0.84, 1.1], [0, 0.05, 0.05, 0]),
  ]),
  [PET_TRICK.SHAKE]: new THREE.AnimationClip(PET_TRICK.SHAKE, 1.1, [
    new THREE.NumberKeyframeTrack(".rotation[z]", [0, 0.22, 0.45, 0.68, 0.88, 1.1], [0, 0.32, 0.22, 0.32, 0.22, 0]),
    new THREE.NumberKeyframeTrack(".rotation[x]", [0, 0.22, 0.88, 1.1], [0, -0.2, -0.2, 0]),
  ]),
  [PET_TRICK.ROLL]: new THREE.AnimationClip(PET_TRICK.ROLL, 1.15, [
    new THREE.NumberKeyframeTrack(".rotation[z]", [0, 0.2, 0.58, 0.98, 1.15], [0, 0.45, Math.PI, 6.05, 2 * Math.PI]),
    new THREE.NumberKeyframeTrack(".position[y]", [0, 0.2, 0.58, 0.98, 1.15], [0, 0.16, 0.41, 0.18, 0]),
  ]),
};
const FRONT_PAW_BONES = ["frontUprL", "frontLegL_02", "clavicleL"];

function shakeClip(body: THREE.Group) {
  const clip = TRICK_CLIPS[PET_TRICK.SHAKE];
  const paw = FRONT_PAW_BONES.map((name) => body.getObjectByName(name)).find((bone) => bone?.parent);
  if (!paw?.parent) return clip;
  const bodyOrientation = body.getWorldQuaternion(new THREE.Quaternion());
  const parentInverse = paw.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
  const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(bodyOrientation).applyQuaternion(parentInverse);
  const angles = [0, -0.85, -0.6, -0.85, -0.6, 0];
  const values = angles.flatMap((angle) =>
    new THREE.Quaternion().setFromAxisAngle(axis, angle).multiply(paw.quaternion).toArray(),
  );
  const pawTrack = new THREE.QuaternionKeyframeTrack(
    `${paw.uuid}.quaternion`, [0, 0.22, 0.45, 0.68, 0.88, 1.1], values,
  );
  return new THREE.AnimationClip(clip.name, clip.duration, [...clip.tracks, pawTrack]);
}

export function PetResponse({ reaction, species, scale = 1, children }: {
  reaction?: PetReaction;
  species: PetSpecies;
  scale?: number;
  children: ReactNode;
}) {
  const body = useRef<THREE.Group>(null);
  const heart = useRef<THREE.Group>(null);
  const mixer = useRef<THREE.AnimationMixer | null>(null);
  const elapsed = useRef(0);
  const [showHeart, setShowHeart] = useState(false);

  useEffect(() => {
    if (!reaction || !body.current) return;
    let clip: THREE.AnimationClip;
    if (reaction.trick) {
      if (!Object.hasOwn(TRICK_CLIPS, reaction.trick)) return;
      clip = reaction.trick === PET_TRICK.SHAKE ? shakeClip(body.current) : TRICK_CLIPS[reaction.trick as keyof typeof TRICK_CLIPS];
    } else {
      elapsed.current = 0;
      setShowHeart(true);
      if (!reaction.fed) return;
      const sound = species === SHIBA_PET_SPECIES ? "animal_dog" : PET_CLIPS[species].sound;
      if (sound === "rabbit") playSfx(sound);
      else playSound(sound);
      clip = HAPPY;
    }
    const animation = new THREE.AnimationMixer(body.current);
    mixer.current = animation;
    animation.clipAction(clip).setLoop(THREE.LoopOnce, 1).play();
    return () => {
      animation.stopAllAction();
      animation.uncacheRoot(animation.getRoot());
      mixer.current = null;
    };
  }, [reaction, species]);

  useFrame((_, dt) => {
    mixer.current?.update(dt);
    if (!showHeart || !heart.current) return;
    elapsed.current += dt;
    heart.current.position.y = LABEL_BASE_Y * scale + LABEL_GAP + 0.16 + elapsed.current * 0.35;
    if (elapsed.current >= 1.2) setShowHeart(false);
  });

  return (
    <>
      <group ref={body}>{children}</group>
      {showHeart && <group ref={heart} position={[0, LABEL_BASE_Y * scale + LABEL_GAP + 0.16, 0]}>
        <Html center style={{ pointerEvents: "none" }}>
          <img src="/icons/marriage/couple_heart.webp" alt="" width={28} height={28} />
        </Html>
      </group>}
    </>
  );
}

export function PetHold({ bridge, petId, children }: {
  bridge?: GameBridge;
  petId: string;
  children: ReactNode;
}) {
  const hover = useFarmHover("Bấm để chăm · Giữ để vuốt ve", !!bridge);
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const held = useRef(false);
  const cancel = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  };
  useEffect(() => {
    if (!bridge) return;
    window.addEventListener("pointerup", cancel);
    window.addEventListener("pointercancel", cancel);
    return () => {
      cancel();
      window.removeEventListener("pointerup", cancel);
      window.removeEventListener("pointercancel", cancel);
    };
  }, [bridge]);
  if (!bridge) return <>{children}</>;
  return (
    <group
      onPointerDown={(event: ThreeEvent<PointerEvent>) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        cancel();
        held.current = false;
        const { clientX: x, clientY: y } = event.nativeEvent;
        press.current = { x, y, timer: setTimeout(() => {
          press.current = null;
          held.current = true;
          hover.clear();
          bridge.emit({ type: "petCare", action: "pet", petId });
        }, HOLD_MS) };
      }}
      onPointerMove={(event) => {
        if (press.current && Math.hypot(event.nativeEvent.clientX - press.current.x, event.nativeEvent.clientY - press.current.y) > 8) cancel();
        hover.show(event);
      }}
      onPointerOut={() => { cancel(); hover.clear(); }}
      onClick={(event) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        hover.clear();
        if (!held.current) bridge.emit({ type: "petCare", action: "open", petId });
        held.current = false;
      }}
    >
      {children}
    </group>
  );
}

export function PetLabel({ name, sub, scale = 1 }: { name: string; sub: string; scale?: number }) {
  const shown = usePetNamesShown();
  const plate = useMemo(() => namePlate(name, sub, { compact: true }), [name, sub]);
  useDispose(plate, () => {
    plate.material.map?.dispose();
    plate.material.dispose();
  });
  const takingPhoto = useContext(TakingPhoto);
  if (!shown || takingPhoto) return null;
  return <primitive object={plate} position={[0, LABEL_BASE_Y * scale + LABEL_GAP, 0]} />;
}

/** Dòng phụ dưới tên: bậc thân tối đa hiện "Bạn thân của {chủ}". */
export const bestieLine = (bestie?: boolean | null, owner?: string | null) =>
  bestie ? (owner ? `Bạn thân của ${owner}` : "Bạn thân") : "";

const PET_CLIPS = {
  tabby_cat: { idle: "cat_idle1", walk: "cat_walk", run: "cat_run", sound: "animal_cat" },
  corgi: { idle: "dog_idle1", walk: "dog_walk", run: "dog_run", sound: "animal_dog" },
  white_rabbit: {
    idle: "rabbit_ANIM_Rabbit_IdleAlertLookAround",
    walk: "rabbit_ANIM_Rabbit_Gallop",
    run: "rabbit_ANIM_Rabbit_Gallop",
    sound: "rabbit",
  },
} as const;

interface PetMeshProps {
  species: PetSpecies;
  motion?: PetGait;
  playbackRate?: RefObject<number>;
  hungry?: boolean;
  accessory?: string | null;
}

function PetMesh({ species, motion = "idle", playbackRate, hungry, accessory }: PetMeshProps) {
  return (
    <Suspense fallback={null}>
      {species === SHIBA_PET_SPECIES ? (
        <FarmAnimal
          species="DOG"
          at={[0, 0, 0]}
          action={hungry ? "sleep" : motion}
          playbackRate={playbackRate}
          accessory={accessory}
        />
      ) : (
        <AnimatedPet species={species} motion={motion} playbackRate={playbackRate} hungry={hungry} accessory={accessory} />
      )}
    </Suspense>
  );
}

interface AnimatedPetProps extends Omit<PetMeshProps, "species" | "motion"> {
  species: keyof typeof PET_MODELS;
  motion: PetGait;
}

function AnimatedPet({ species, motion, playbackRate, hungry, accessory }: AnimatedPetProps) {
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
  const clips = useMemo(
    () => playbackRate && species !== "corgi" ? animations.map(petStrideClip) : animations,
    [animations, playbackRate, species],
  );
  const { actions } = useAnimations(clips, model);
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

  // Áp nhịp mới sau bước bám chủ (-2), trước mixer của useAnimations (0).
  useFrame(() => {
    const action = actions[clip];
    if (action) action.timeScale = hungry ? 0 : motion === "idle" ? 1 : playbackRate?.current ?? 1;
  }, -1);

  const ready = usePrecompiled(model);
  return (
    <group visible={ready}>
      <primitive object={model} dispose={null} />
      {accessory && <PetAccessoryMesh code={accessory} species={species} source={scene} model={model} />}
    </group>
  );
}

interface HomePetsProps {
  pets: readonly { id: string; species: string; name: string; scale?: number; bestie?: boolean; fedUntil?: string | null; accessory?: string | null }[];
  ownerName?: string | null;
  bridge?: GameBridge;
  reaction?: PetReaction;
  clockOffset?: number;
  renderBowl?: (petId: string, fed: boolean) => ReactNode;
}

const HOME_PET_SPACE = 0.95;
// Bát ăn trước chậu cây bên phải thềm, ngoài chân nhà mọi cấp
const PET_BOWLS: [number, number, number] = [FARM.house[0] + 1.8, 0, FARM.house[2] + 7.3];

export function HomePets({ pets, ownerName, bridge, reaction, clockOffset = 0, renderBowl }: HomePetsProps) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const next = Math.min(...pets.map((pet) => Date.parse(pet.fedUntil ?? "") - clockOffset).filter((end) => end > now));
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, next - Date.now()) + 5);
    return () => clearTimeout(timer);
  }, [pets, clockOffset, now]);
  // Đăng ký vị trí thú cưng ở sân nhà (thấp 0,55 m: chặn đi xuyên nhưng nhảy/lộn qua được)
  useEffect(() => {
    if (!renderBowl) return;
    const [baseX, , baseZ] = PET_BOWLS;
    setDynamicGroup(
      "home-pets",
      pets.flatMap((pet, i) =>
        isPetSpecies(pet.species)
          ? [{ kind: "circle" as const, x: baseX + i * HOME_PET_SPACE, z: baseZ, r: 0.22, height: 0.55 }]
          : [],
      ),
    );
    return () => setDynamicGroup("home-pets", []);
  }, [pets, renderBowl]);
  return (
    <group position={renderBowl ? PET_BOWLS : undefined}>
      {pets.map((pet, i) => {
        if (!isPetSpecies(pet.species)) return null;
        const fed = !!pet.fedUntil && Date.parse(pet.fedUntil) > now + clockOffset;
        return (
          <group key={pet.id} position={[i * HOME_PET_SPACE, 0, 0]}>
            <group name={pet.name} rotation-y={0.7 - i * 0.5}>
              <PetHold bridge={bridge} petId={pet.id}>
                <PetResponse species={pet.species} scale={pet.scale} reaction={reaction?.petId === pet.id ? reaction : undefined}>
                  <Grow scale={pet.scale}>
                    <PetMesh species={pet.species} hungry={pet.fedUntil !== undefined && !fed} accessory={pet.accessory} />
                  </Grow>
                </PetResponse>
              </PetHold>
              <PetLabel name={pet.name} sub={bestieLine(pet.bestie, ownerName)} scale={pet.scale} />
            </group>
            {renderBowl && (
              <group position={[0, 0, 0.85]}>
                {renderBowl(pet.id, fed)}
              </group>
            )}
          </group>
        );
      })}
    </group>
  );
}

interface PetCompanionProps {
  species: string;
  ownerRunning: boolean;
  name?: string | null;
  owner: RefObject<THREE.Group | null>;
  scale?: number | null;
  bestie?: boolean | null;
  ownerName?: string | null;
  reaction?: PetReaction;
  accessory?: string | null;
  remote?: { bridge: GameBridge; petId: string };
}

const PET_HIDE_DISTANCE = 5;
const PET_HIDDEN_SCALE = 0.015;
const PET_GROUPS = new WeakMap<THREE.Scene, Set<THREE.Group>>();
const MEET_RANGE_M = 1.45;
const MEET_DURATION_S = 1.65;
const MEET_INTERVAL_S = 18;

export function PetCompanion({ species, name, owner, ownerRunning, scale, bestie, ownerName, reaction, accessory, remote }: PetCompanionProps) {
  const colliderKey = `pet:${useId()}`;
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const initialized = useRef(false);
  const [motion, setMotion] = useState<PetGait>("idle");
  const target = useMemo(() => new THREE.Vector3(), []);
  const ownerSpeed = useRef(0);
  const petSpeed = useRef(0);
  const playbackRate = useRef(1);
  const hidden = useRef(false);
  const growthScale = scale ?? 1;
  const scene = useThree((state) => state.scene);
  const nextMeetAt = useRef(0);
  const meeting = useRef<{ other: THREE.Group; until: number } | null>(null);
  const [remoteReaction, setRemoteReaction] = useState<PetReaction>();
  const remoteBridge = remote?.bridge;
  const remotePetId = remote?.petId;
  useEffect(() => {
    if (!remoteBridge || !remotePetId) return;
    return remoteBridge.onCommand((command) => {
      if (command.type === "remotePetReaction" && command.petId === remotePetId) setRemoteReaction(command);
    });
  }, [remoteBridge, remotePetId]);
  useEffect(() => {
    if (!remoteReaction) return;
    const timer = setTimeout(() => setRemoteReaction(undefined), 1300);
    return () => clearTimeout(timer);
  }, [remoteReaction]);
  useEffect(() => {
    if (!root.current) return;
    const pet = root.current;
    const group = PET_GROUPS.get(scene) ?? new Set<THREE.Group>();
    PET_GROUPS.set(scene, group);
    group.add(pet);
    return () => {
      group.delete(pet);
      setDynamicGroup(colliderKey, []);
    };
  }, [scene, species, colliderKey]);

  useFrame((_, dt) => {
    const avatar = owner.current;
    const pet = root.current;
    const mesh = body.current;
    if (!avatar || !pet || !mesh || !isPetSpecies(species) || dt <= 0) return;
    const yaw = avatar.rotation.y;
    const { x, z } = avatar.position;
    const oldX = target.x;
    const oldZ = target.z;
    target.set(x - Math.sin(yaw), 0, z - Math.cos(yaw));
    target.y = citySurfaceHeight(target.x, target.z);
    if (!initialized.current) {
      pet.position.copy(target);
      pet.rotation.y = yaw;
      mesh.scale.setScalar(growthScale);
      initialized.current = true;
      return;
    }
    const step = Math.min(dt, 0.05);
    mesh.scale.setScalar(THREE.MathUtils.damp(mesh.scale.x, growthScale, 4, step));
    const config = PET_LOCOMOTION[species];
    const maxSpeed = config.maxFollowSpeed * mesh.scale.x;
    ownerSpeed.current = THREE.MathUtils.damp(ownerSpeed.current, Math.hypot(target.x - oldX, target.z - oldZ) / dt, 8, step);

    if (hidden.current) {
      pet.position.copy(target);
      pet.rotation.y = yaw;
      if (ownerSpeed.current > maxSpeed * 0.98) return;
      hidden.current = false;
      pet.visible = true;
    }
    const now = performance.now() / 1000;
    if (ownerSpeed.current > 0.45) meeting.current = null;
    else if (now >= nextMeetAt.current) {
      nextMeetAt.current = now + 0.25;
      for (const other of PET_GROUPS.get(scene) ?? []) {
        if (other === pet || !other.visible || pet.position.distanceToSquared(other.position) > MEET_RANGE_M ** 2) continue;
        meeting.current = { other, until: now + MEET_DURATION_S };
        nextMeetAt.current = now + MEET_INTERVAL_S;
        break;
      }
    }
    const meet = meeting.current;
    const remaining = (meet?.until ?? 0) - now;
    let dx = target.x - pet.position.x;
    let dz = target.z - pet.position.z;
    if (meet && remaining > 0 && remaining < 1.15) {
      const phase = (1.15 - remaining) / 1.15;
      dx += Math.sin(phase * Math.PI * 2) * 0.32;
      dz += Math.sin(phase * Math.PI) * 0.32;
    }

    const distance = Math.hypot(dx, dz);
    const blend = 1 - Math.exp(-11 * step);
    // Theo xe bằng nhịp chạy tối đa, chỉ đưa thú về gần chủ sau khi đã khuất.
    const visibility = distance > PET_HIDE_DISTANCE ? 0 : 1;
    pet.scale.setScalar(THREE.MathUtils.damp(pet.scale.x, visibility, 12, step));
    if (visibility === 0 && pet.scale.x <= PET_HIDDEN_SCALE) {
      pet.visible = false;
      hidden.current = true;
      petSpeed.current = 0;
      playbackRate.current = 1;
      setDynamicGroup(colliderKey, []);
      if (motion !== "idle") setMotion("idle");
      return;
    }

    const facing = meet && remaining >= 1.15
      ? Math.atan2(meet.other.position.x - pet.position.x, meet.other.position.z - pet.position.z)
      : distance > 0.08 ? Math.atan2(dx, dz) : yaw;
    const turn = facing - pet.rotation.y;
    pet.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * blend;
    const moved = Math.min(distance * blend, maxSpeed * step);
    if (distance > 0) {
      pet.position.x += (dx / distance) * moved;
      pet.position.z += (dz / distance) * moved;
      pet.position.y = citySurfaceHeight(pet.position.x, pet.position.z);
    }
    // Cập nhật vị trí thú đang theo chân để chặn đi xuyên (cao 0,55 m nên vẫn nhảy/lộn qua được)
    setDynamicGroup(colliderKey, [{ kind: "circle", x: pet.position.x, z: pet.position.z, r: 0.22, height: 0.55 }]);
    const speed = moved / dt;
    petSpeed.current = THREE.MathUtils.damp(petSpeed.current, speed, 8, step);
    const next = getPetGait(species, speed, mesh.scale.x, motion, petSpeed.current, ownerRunning);
    playbackRate.current = next.timeScale;
    if (next.gait !== motion) setMotion(next.gait);
  }, -2);
  if (!isPetSpecies(species)) return null;
  const activeReaction = reaction ?? (remoteReaction?.petId === remotePetId ? remoteReaction : undefined);
  return (
    <group ref={root} name={name ?? species} onClick={remote && ((event) => {
      if (event.button !== 0 || event.delta > 6) return;
      event.stopPropagation();
      remote.bridge.emit({ type: "petCare", action: "street", petId: remote.petId });
    })}>
      <group ref={body}>
        <PetResponse species={species} reaction={activeReaction}>
          <PetMesh key={species} species={species} motion={motion} playbackRate={playbackRate}
            hungry={activeReaction?.fed === false && motion === "idle"} accessory={accessory} />
        </PetResponse>
      </group>
      {name && <PetLabel name={name} sub={bestieLine(bestie, ownerName)} scale={scale ?? 1} />}
    </group>
  );
}
