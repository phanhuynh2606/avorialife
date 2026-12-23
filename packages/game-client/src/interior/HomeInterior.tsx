import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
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
import { roomGeometry, roomMaterials } from "./home-room";
import { roomError, type RoomPiece } from "@avoria/game-config";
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
  floor = 0,
  setFloor,
  shop,
  draft,
  move,
  bridge,
  character,
  night,
  leave,
  pet,
  onAvatarReady,
}: {
  room: RoomState;
  floor?: number;
  setFloor?: (floor: number) => void;
  shop?: boolean;
  draft?: RoomPiece;
  move?: (p: RoomPiece) => void;
  bridge: GameBridge;
  character?: RealtimeLook;
  night: number;
  leave: () => void;
  /** Đổi đồ họa khi đang trong nhà: màn chờ đợi nhân vật ở đây, không phải ngoài vườn. */
  onAvatarReady?: () => void;
  pet?: Parameters<typeof PlayerController>[0]["walkingPet"];
}) {
  const selected = draft?.code;
  const pieces = useMemo(
    () =>
      room.placed.filter(
        (p) => (p.floor ?? 0) === floor && p.code !== selected,
      ),
    [room, floor, selected],
  );
  const { width, depth } = roomSize(room.level, floor),
    edge = depth * CELL,
    mid = (width * CELL) / 2;
  const setEvents = useThree((s) => s.setEvents);
  useEffect(() => {
    // Vườn ẩn vẫn nằm trong cảnh: tia bấm phải bỏ qua mọi vật đang ẩn.
    setEvents({
      filter: (hits) =>
        hits.filter(({ object }) => {
          for (let o: T.Object3D | null = object; o; o = o.parent)
            if (!o.visible) return false;
          return true;
        }),
    });
    return () => setEvents({ filter: undefined });
  }, [setEvents]);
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
  const materials = useMemo(roomMaterials, []);
  useEffect(() => () => materials.forEach((m) => m.dispose()), [materials]);
  const geo = useMemo(
    () => roomGeometry(room.level, pieces, true, floor, !!selected),
    [room, pieces, floor, selected],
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
  const shownFloor = useRef(floor);
  const start = useMemo(() => [mid, 0, edge - 1.45] as const, [edge, mid]);
  useFrame(({ camera, size }, dt) => {
    const player = body.current;
    if (!player) return;
    if (shop) {
      pad.current = { x: 0, z: 0, running: false };
      if (clip !== "idle") setClip("idle");
      if (draft) {
        const span = Math.max((mid * size.height) / size.width, edge * 0.5);
        camera.position.set(mid, span * 3.3, edge * 0.5 + span * 1.85);
        camera.lookAt(mid, 0, edge * 0.5);
      }
      return;
    }
    if (shownFloor.current !== floor) {
      // Đổi tầng thì đứng ngay đầu hoặc chân cầu thang.
      shownFloor.current = floor;
      player.position.set(13.5 * CELL, 0, (floor ? 0.9 : 9.2) * CELL);
      player.rotation.y = floor ? Math.PI : 0;
    }
    if (!clear(player.position.x, player.position.z))
      player.position.set(...start);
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
      pos.x > 12 * CELL &&
      pos.x < 15 * CELL &&
      (floor === 0
        ? z < 0 && pos.z > 8 * CELL && pos.z < 8.58 * CELL
        : z > 0 && pos.z > 1.4 * CELL && pos.z < 2 * CELL)
    )
      setFloor?.(1 - floor);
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
      {room.level === 1 && !draft && (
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
      {room.level === 3 && (
        <pointLight
          color="#ff8434"
          // Tầng trên không có lò sưởi nhưng vẫn giữ đèn: bớt một đèn là phải biên dịch lại cả phòng.
          intensity={floor ? 0 : 4}
          distance={3}
          position={[16 * CELL, 0.52, 4.2 * CELL]}
        />
      )}
      <mesh
        scale={CELL}
        geometry={geo}
        material={materials}
        castShadow
        receiveShadow
      />
      {room.level === 2 && <Plant x={width * CELL - 0.55} y={0.55} />}
      <group
        ref={body}
        visible={!draft}
        name="local-player"
        position={start}
        rotation-y={Math.PI}
      >
        <Suspense fallback={null}>
          <PresetAvatar
            immediate
            onReady={onAvatarReady}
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
      {draft && move && (
        <Placement
          draft={draft}
          room={room}
          move={move}
          materials={materials}
        />
      )}
      {!draft && pet && (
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

function Placement({
  draft,
  room,
  move,
  materials,
}: {
  draft: RoomPiece;
  room: RoomState;
  move: (p: RoomPiece) => void;
  materials: T.MeshStandardMaterial[];
}) {
  const item = furniture(draft.code)!;
  const [x, z, a, b] = decorRect(item, draft.x, draft.z, draft.rot);
  const { width, depth } = roomSize(room.level, draft.floor);
  const grid = useMemo(() => {
    const vertices = [];
    for (let i = 0; i <= width; i++) vertices.push(i, 0, 0, i, 0, depth);
    for (let i = 0; i <= depth; i++) vertices.push(0, 0, i, width, 0, i);
    return new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  }, [width, depth]);
  useEffect(() => () => grid.dispose(), [grid]);
  const geometry = useMemo(
    () => roomGeometry(room.level, [draft], false, draft.floor),
    [draft, room.level],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  function drag(point: T.Vector3) {
    const left = Math.round(point.x / CELL - (a - x) / 2);
    const top =
      item.surface === "wall" ? 0 : Math.round(point.z / CELL - (b - z) / 2);
    if (left !== x || top !== z) move({ ...draft, x: left, z: top });
  }
  return (
    <group scale={CELL}>
      <mesh geometry={geometry} material={materials} />
      <lineSegments geometry={grid} position-y={0.07}>
        <lineBasicMaterial color="#976d4a" />
      </lineSegments>
      <mesh position={[(a + x) / 2, 0.16, (b + z) / 2]} renderOrder={9}>
        <boxGeometry args={[a - x, 0.05, b - z]} />
        <meshBasicMaterial
          transparent
          opacity={0.48}
          depthTest={false}
          color={
            roomError(room.level, draft, room.placed) ? "#ff2626" : "#20ff7e"
          }
        />
      </mesh>
      <mesh
        position={[width / 2, 0, depth / 2]}
        rotation-x={-Math.PI / 2}
        onPointerDown={(e) => drag(e.point)}
        onPointerMove={(e) => {
          if (e.buttons) drag(e.point);
        }}
      >
        <planeGeometry args={[width + 5, depth + 5]} />
        <meshBasicMaterial visible={false} />
      </mesh>
    </group>
  );
}
