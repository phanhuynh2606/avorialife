import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as T from "three/webgpu";
import type { RealtimeLook, RoomState } from "@avoria/contracts";
import {
  CHARACTERS_CONFIG,
  roomSize,
  roomFixtures,
  decorRect,
  furniture,
} from "@avoria/game-config";
import { PresetAvatar } from "../avatar/PresetAvatar";
import { PetCompanion } from "../PetCompanion";
import type { PlayerController } from "../player";
import type { GameBridge } from "../bridge";
import {
  MOVEMENT_KEYS,
  usePlayerMovementKeys,
  useHeldMovementKeys,
} from "../hooks/use-player-movement-keys";
import { roomGeometry } from "./home-room";
import { Plant } from "./shell";

const CELL = 0.62;

function FrontColumn({
  x,
  body,
}: {
  x: number;
  body: React.RefObject<T.Group | null>;
}) {
  const material = useRef<T.MeshStandardMaterial>(null);
  useFrame(() => {
    if (!material.current || !body.current) return;
    const p = body.current.position;
    material.current.opacity =
      p.z < 8.5 * CELL && Math.abs(p.x - x * CELL) < 0.64 ? 0.18 : 1;
  });
  return (
    <group scale={CELL} position={[x * CELL, 0, 8.5 * CELL]}>
      <mesh position-y={0.26} receiveShadow>
        <boxGeometry args={[0.68, 0.52, 0.68]} />
        <meshStandardMaterial color="#a6947b" />
      </mesh>
      <mesh position-y={3.12} castShadow>
        <cylinderGeometry args={[0.19, 0.21, 5.25, 18]} />
        <meshStandardMaterial ref={material} transparent color="#552c21" />
      </mesh>
    </group>
  );
}
export function HomeInterior({
  room,
  bridge,
  character,
  night,
  leave,
  pet,
}: {
  room: RoomState;
  bridge: GameBridge;
  character?: RealtimeLook;
  night: number;
  leave: () => void;
  pet?: Parameters<typeof PlayerController>[0]["walkingPet"];
}) {
  const [floor, setFloor] = useState(0);
  const pieces = useMemo(
    () => room.placed.filter((p) => (p.floor ?? 0) === floor),
    [room, floor],
  );
  const { width, depth } = roomSize(room.level, floor),
    edge = depth * CELL,
    mid = (width * CELL) / 2;
  const body = useRef<T.Group>(null);
  const held = useHeldMovementKeys();
  const run = useRef(false);
  usePlayerMovementKeys(
    held,
    run,
    useRef(null),
    useRef<T.Vector3[]>([]),
    useRef(false),
    false,
    false,
    () => {},
  );
  const pad = useRef({ x: 0, z: 0, running: false });
  useEffect(
    () =>
      bridge.onCommand((c) => {
        if (c.type === "walkPad") pad.current = c;
      }),
    [bridge],
  );
  const [clip, setClip] = useState<"walk" | "run" | "idle">("idle");
  const geo = useMemo(
    () => roomGeometry(room.level, pieces, true, floor),
    [room, pieces, floor],
  );
  useEffect(() => () => geo.dispose(), [geo]);
  const obstacles = useMemo(
    () =>
      roomFixtures(room.level, floor).concat(
        pieces.flatMap((p) => {
          const i = furniture(p.code)!;
          return i.surface === "floor" ? [decorRect(i, p.x, p.z, p.rot)] : [];
        }),
      ),
    [room, pieces, floor],
  );
  function clear(x: number, z: number) {
    const r = 0.27;
    return (
      x > r &&
      (z > r || (floor && z > -0.72 && Math.abs(x - mid) < 0.65)) &&
      x < width * CELL - r &&
      z < edge - r &&
      !obstacles.some(
        ([l, t, a, b]) =>
          x > l * CELL - r &&
          x < a * CELL + r &&
          z > t * CELL - r &&
          z < b * CELL + r,
      )
    );
  }
  const start = useMemo(() => [mid, 0, edge - 1.45] as const, [edge, mid]);
  useFrame(({ camera, size }, dt) => {
    const player = body.current;
    if (!player) return;
    let { x, z } = pad.current;
    for (const code of held.current) {
      const d = MOVEMENT_KEYS[code];
      if (d) {
        x += d[0];
        z += d[1];
      }
    }
    const len = Math.hypot(x, z),
      fast = run.current || pad.current.running;
    const pos = player.position;
    const beforeX = pos.x,
      beforeZ = pos.z;
    if (len) {
      const step = (Math.min(dt, 0.05) * (fast ? 4 : 2.35)) / len;
      if (clear(pos.x + x * step, pos.z)) pos.x += x * step;
      if (clear(pos.x, pos.z + z * step)) pos.z += z * step;
      player.rotation.y = Math.atan2(x, z);
    }
    const next =
      pos.x === beforeX && pos.z === beforeZ ? "idle" : fast ? "run" : "walk";
    if (next !== clip) setClip(next);
    if (
      room.level === 3 &&
      pos.x > 11.4 * CELL &&
      pos.x < 15.5 * CELL &&
      (floor === 0
        ? pos.z > 8 * CELL && pos.z < 8.58 * CELL
        : pos.z > 7 * CELL && pos.z < 7.54 * CELL)
    )
      setFloor(1 - floor);
    if (pos.z < 0.68 && Math.abs(pos.x - mid) < 0.7 && !floor) leave();
    const distance = Math.max(
      4.8,
      Math.min(8, (5.2 * size.height) / size.width),
    );
    camera.position.set(mid + (pos.x - mid) * 0.76, 3.32, pos.z + distance);
    camera.lookAt(mid + (pos.x - mid) * 0.85, 1.04, pos.z - 1.45);
  });
  return (
    <>
      <color attach="background" args={[night > 0.5 ? "#414763" : "#a2dcf5"]} />
      <hemisphereLight args={["#fff1d7", "#e6af8b", 1.65 - night * 0.5]} />
      <directionalLight
        position={[mid - 3, 9, 2]}
        intensity={2.25 - night * 0.7}
        color="#ffe0ad"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-14}
        shadow-camera-right={14}
        shadow-camera-top={14}
        shadow-camera-bottom={-14}
        shadow-normalBias={0.018}
      />
      {room.level === 1 && (
        <mesh
          position={[mid, 3.72, edge / 2]}
          rotation-x={Math.PI / 2}
          receiveShadow
        >
          <planeGeometry args={[width * CELL + 0.6, edge + 0.9]} />
          <meshStandardMaterial color="#c28c42" />
        </mesh>
      )}
      {room.level === 2 &&
        [6, 12].map((x) => <FrontColumn key={x} x={x} body={body} />)}
      {room.level === 3 && !floor && (
        <pointLight
          color="#ff8434"
          intensity={4}
          distance={3}
          position={[16 * CELL, 0.52, 4.2 * CELL]}
        />
      )}
      <mesh scale={CELL} geometry={geo} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.78} />
      </mesh>
      {room.level === 2 && <Plant x={width * CELL - 0.55} y={0.55} />}
      <group
        ref={body}
        name="local-player"
        position={start}
        rotation-y={Math.PI}
      >
        <Suspense fallback={null}>
          <PresetAvatar
            preset={character?.preset}
            colors={
              character?.colors ??
              CHARACTERS_CONFIG.presets[CHARACTERS_CONFIG.defaultPreset]!
                .defaultColors
            }
            outfit={character?.outfit}
            clip={clip}
          />
        </Suspense>
      </group>
      {pet && (
        <PetCompanion
          owner={body}
          ownerRunning={clip === "run"}
          species={pet.species}
          name={pet.name}
          scale={pet.scale}
          bestie={pet.bestie}
          ownerName={pet.ownerName}
          accessory={pet.accessory}
        />
      )}
    </>
  );
}
