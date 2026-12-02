import { useFrame } from "@react-three/fiber";
import { Suspense, useMemo, useRef, useState, type RefObject } from "react";
import * as THREE from "three/webgpu";
import {
  isPetSpecies,
  SHIBA_PET_SPECIES,
  type PetSpecies,
} from "@avoria/game-config";
import { citySurfaceHeight } from "./city-surface";
import { FarmAnimal } from "./FarmAnimal";
import { useDispose } from "./hooks/use-dispose";
import { E, makeKit } from "./kit";

const LOOKS = {
  tabby_cat: {
    fur: "#947258",
    light: "#e9d4b0",
    accent: "#48382f",
    body: 0.85,
    ears: "point",
    tail: "long",
    collar: "#609c81",
  },
  corgi: {
    fur: "#e49b55",
    light: "#fff2dc",
    accent: "#bd703a",
    body: 1.2,
    ears: "round",
    tail: "short",
    collar: "#527b9f",
  },
  white_rabbit: {
    fur: "#eee9df",
    light: "#fff7f0",
    accent: "#ebabb8",
    body: 0.8,
    ears: "long",
    tail: "short",
    collar: "#a07baa",
  },
} as const;

function buildPet(species: keyof typeof LOOKS) {
  const look = LOOKS[species];
  const kit = makeKit(
    {
      fur: look.fur,
      light: look.light,
      accent: look.accent,
      nose: "#402e31",
      collar: look.collar,
    },
    138,
  );
  const ball = (
    color: "fur" | "light" | "accent" | "nose" | "collar",
    at: [number, number, number],
    scale: [number, number, number],
    tilt = 0,
  ) =>
    kit.add(
      color,
      new THREE.SphereGeometry(1, 10, 7).scale(...scale),
      at,
      E(0, 0, tilt),
      0.015,
    );
  const lift = look.ears === "round" ? 0.24 : 0.27;
  ball("fur", [0, lift, -0.065], [0.145, 0.145, 0.255 * look.body]);
  ball("light", [0, lift - 0.045, 0.085], [0.128, 0.12, 0.14]);
  ball("collar", [0, lift + 0.065, 0.14], [0.125, 0.11, 0.06]);
  ball("fur", [0, lift + 0.13, 0.23], [0.155, 0.15, 0.15]);
  ball("light", [0, lift + 0.085, 0.335], [0.106, 0.067, 0.064]);
  ball(
    look.ears === "long" ? "accent" : "nose",
    [0, lift + 0.11, 0.389],
    [0.031, 0.02, 0.015],
  );
  for (const side of [-1, 1]) {
    for (const z of [-0.205 * look.body, 0.105]) {
      ball("fur", [side * 0.09, lift * 0.5, z], [0.047, lift * 0.5, 0.067]);
      ball("light", [side * 0.09, 0.034, z + 0.018], [0.049, 0.035, 0.071]);
    }
    const x = side * 0.095;
    const earHeight =
      look.ears === "long" ? 0.15 : look.ears === "round" ? 0.1 : 0.08;
    if (look.ears === "point") {
      kit.add(
        "fur",
        new THREE.ConeGeometry(0.073, 0.154, 5),
        [x, lift + 0.27, 0.22],
        E(-0.15, 0, -side * 0.2),
        0.02,
      );
    } else {
      ball(
        "fur",
        [x, lift + 0.25 + earHeight / 2, 0.2],
        [look.ears === "long" ? 0.053 : 0.078, earHeight, 0.038],
        -side * 0.21,
      );
    }
    ball(
      "accent",
      [x, lift + 0.25 + earHeight / 2, 0.229],
      [0.032, earHeight * 0.62, 0.015],
      -side * 0.21,
    );
    ball("nose", [side * 0.073, lift + 0.15, 0.355], [0.019, 0.025, 0.012]);
    ball("light", [side * 0.068, lift + 0.159, 0.364], [0.006, 0.008, 0.004]);
    if (look.tail === "long") {
      for (const z of [-0.19, -0.1, -0.01]) {
        ball(
          "accent",
          [side * 0.128, lift + 0.045, z],
          [0.019, 0.067, 0.029],
          side * 0.23,
        );
      }
    }
  }
  if (look.tail === "long") {
    ball("accent", [0, lift + 0.11, -0.31], [0.042, 0.17, 0.045], -0.37);
  } else {
    ball(
      "light",
      [0, lift + 0.018, -0.12 - 0.2 * look.body],
      [0.069, 0.065, 0.071],
    );
  }
  return kit.finish();
}

function PetMesh({
  species,
  moving = false,
}: {
  species: PetSpecies;
  moving?: boolean;
}) {
  if (species === SHIBA_PET_SPECIES) {
    return (
      <Suspense fallback={null}>
        <FarmAnimal
          species="DOG"
          at={[0, 0, 0]}
          action={moving ? "walk" : "idle"}
        />
      </Suspense>
    );
  }
  return <ProceduralPetMesh species={species} />;
}

function ProceduralPetMesh({ species }: { species: keyof typeof LOOKS }) {
  const parts = useMemo(() => buildPet(species), [species]);
  useDispose(parts, (geometries) =>
    geometries.forEach(([, geometry]) => geometry.dispose()),
  );
  return (
    <>
      {parts.map(([color, geometry]) => (
        <mesh key={color} geometry={geometry} castShadow>
          <meshStandardMaterial vertexColors roughness={0.85} />
        </mesh>
      ))}
    </>
  );
}

interface HomePetsProps {
  pets: readonly { id: string; species: string; name: string }[];
}

export function HomePets({ pets }: HomePetsProps) {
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
              <PetMesh species={pet.species} />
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
}

export function PetCompanion({ species, name, owner }: PetCompanionProps) {
  const root = useRef<THREE.Group>(null);
  const mesh = useRef<THREE.Group>(null);
  const initialized = useRef(false);
  const [dogWalking, setDogWalking] = useState(false);
  const target = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }, dt) => {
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
    if (species === SHIBA_PET_SPECIES) {
      if (moving !== dogWalking) setDogWalking(moving);
    } else if (mesh.current) {
      mesh.current.position.y = moving
        ? Math.abs(Math.sin(clock.elapsedTime * 14)) * 0.045
        : 0;
    }
  });
  if (!isPetSpecies(species)) return null;
  return (
    <group ref={root} name={name ?? species}>
      <group key={species} ref={mesh}>
        <PetMesh species={species} moving={dogWalking} />
      </group>
    </group>
  );
}
