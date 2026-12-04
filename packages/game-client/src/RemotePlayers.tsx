// Người chơi khác ngoài phố: 3 tầng LOD (≤ 25 m Character đủ, 25–60 m 1 InstancedMesh tô màu áo, > 60 m ẩn).
// Ngoại hình thật do server gửi (r.look); người chưa có thì chọn mẫu theo mã người chơi.
import { PetCompanion } from "./PetCompanion";
import { useDispose } from "./hooks/use-dispose";
import { useContactShadow } from "./ContactShadows";
import { memo, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { PresetAvatar } from "./avatar/PresetAvatar";
import { SIT_CLIP } from "./avatar/constants";
import { nearestBenchSeat, type BenchSeat } from "./hanoi/hanoi-benches";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { CHARACTERS_CONFIG, GUILD_BADGE, VEHICLES, WORLD_CONFIG, type EmoteCode } from "@avoria/game-config";

const DEFAULT_COLORS = CHARACTERS_CONFIG.presets[CHARACTERS_CONFIG.defaultPreset]!.defaultColors;
import type { GameBridge, RemotePlayerView } from "./bridge";
import { SAMPLE_LOOKS } from "./character";
import { namePlate } from "./npcs";
import { usePlayerPos } from "./hooks/use-player-pos";
import { VehicleMesh, vehicleKindOf, vehicleRiderSeat } from "./vehicles";

// Dáng "sit" (hông cao 0,66 m): hạ hông xuống ngay trên mặt yên từng xe, lùi ra sau như người lái của mình
const SIT = {
  bicycle: { y: 0.14, z: -0.2 },
  ebike: { y: 0.115, z: -0.22 },
  motorbike: { y: 0.2, z: -0.2 },
  car: { y: 0.25, z: -0.28 },
} as const;
import { OverheadBubble } from "./speechBubble";
import { citySurfaceHeight } from "./city-surface";
import { hallSeatOf } from "./interior/hall-seats";
import type { RealtimeMarriage } from "@avoria/contracts";
import { MarriageHearts } from "./MarriageHearts";

const NEAR_R = 40,
  MID_R = 60,
  INST_CAP = 200;
// xa quá ngần này (dịch chuyển, đổi zone, mất gói lâu) thì đặt thẳng tới chỗ mới thay vì trượt dài
const TELEPORT = 6;

type Remote = RemotePlayerView & { pos: THREE.Vector3; motionSpeed: number; updatedAt: number };

const lookOf = (id: string) =>
  SAMPLE_LOOKS[
    [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) %
      SAMPLE_LOOKS.length
  ]!;

function stepPos(pos: THREE.Vector3, r: Remote, dt: number) {
  const dx = r.x - pos.x,
    dz = r.y - pos.z,
    d = Math.hypot(dx, dz);
  if (d > TELEPORT) pos.set(r.x, 0, r.y);
  else if (d > 0.02) {
    const baseSpeed = r.riding
      ? (VEHICLES[r.vehicle ?? "bicycle"] ?? VEHICLES.bicycle!).speed
      : r.motionSpeed;
    const step = Math.min(d, baseSpeed * 1.25 * Math.min(dt, 0.05));
    pos.x += (dx / d) * step;
    pos.z += (dz / d) * step;
  }
  return { dx, dz, d };
}

const RemoteAvatar = memo(function RemoteAvatar({
  r,
  chat,
  emote,
  marriage,
  spousePosition,
}: {
  r: Remote;
  chat?: string;
  emote?: EmoteCode;
  marriage?: RealtimeMarriage | null;
  spousePosition?: () => THREE.Vector3 | undefined;
}) {
  const group = useRef<THREE.Group>(null);
  const [pet, setPet] = useState({ species: r.petSpecies, name: r.petName, scale: r.petScale, bestie: r.petBestie });
  const [moving, setMoving] = useState(false);
  const [running, setRunning] = useState(false);
  const [riding, setRiding] = useState(!!r.riding);
  useContactShadow(group, riding ? vehicleKindOf(r.vehicle ?? "bicycle") : undefined);
  const [seated, setSeated] = useState(false);
  // "Ngồi" cạnh ghế đá: ngồi tới khi server báo người đó rời chỗ đứng (biểu cảm chỉ sống 3 giây)
  const bench = useRef<{ seat: BenchSeat; x: number; y: number } | null>(null);
  const [onBench, setOnBench] = useState(false);
  useEffect(() => {
    if (emote !== "sit" || r.riding) return;
    const seat = nearestBenchSeat(r.x, r.y);
    if (seat) {
      bench.current = { seat, x: r.x, y: r.y };
      setOnBench(true);
    }
  }, [emote, r]);
  const plate = useMemo(() => {
    const badge = r.guildBadge;
    const badgeLabel = badge === GUILD_BADGE.GOLD ? "Vàng" : badge === GUILD_BADGE.SILVER ? "Bạc" : badge === GUILD_BADGE.BRONZE ? "Đồng" : "";
    const guild = r.guildTag ? [`[${r.guildTag}]`, badgeLabel].filter(Boolean).join(" · ") : "";
    const marriageSub = marriage ? `${marriage.ringTitle} · Phu thê cùng ${marriage.spouseDisplayName}` : "";
    return namePlate(
      marriage ? `💍 ${r.username}` : r.username,
      [guild, marriageSub].filter(Boolean).join(" · "),
    );
  }, [r.username, r.guildTag, r.guildBadge, marriage]);
  useDispose(plate, () => {
      plate.material.map?.dispose();
      plate.material.dispose();
    });
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    if (pet.species !== r.petSpecies || pet.name !== r.petName || pet.scale !== r.petScale || pet.bestie !== r.petBestie) {
      setPet({ species: r.petSpecies, name: r.petName, scale: r.petScale, bestie: r.petBestie });
    }
    // ngồi bàn Cung Giải Trí: đặt vào ghế, quay vào bàn (presence vẫn là chỗ đứng trước bàn)
    if (bench.current && Math.hypot(r.x - bench.current.x, r.y - bench.current.y) > 0.1) {
      bench.current = null;
      setOnBench(false);
    }
    const seat = hallSeatOf(r.playerId) ?? bench.current?.seat;
    const { dx, dz, d } = seat ? { dx: 0, dz: 0, d: 0 } : stepPos(g.position, r, dt);
    if (seat) g.position.set(seat.x, 0, seat.z);
    g.position.y = citySurfaceHeight(g.position.x, g.position.z) + 0.008;
    r.pos.copy(g.position);
    if (seat) g.rotation.y = seat.yaw;
    else if (d > 0.02) g.rotation.y = Math.atan2(dx, dz);
    if (!!seat !== seated) setSeated(!!seat);
    const go = d > 0.05;
    if (go !== moving) setMoving(go);
    const run = !r.riding && r.motionSpeed > WORLD_CONFIG.walkSpeed;
    if (run !== running) setRunning(run);
    if (!!r.riding !== riding) setRiding(!!r.riding);
  });
  const remoteCode = r.vehicle ?? "bicycle";
  const remoteSeat = riding ? vehicleRiderSeat(remoteCode) : null;
  return (
    <>
      {pet.species && <PetCompanion owner={group} species={pet.species} name={pet.name} scale={pet.scale} bestie={pet.bestie} ownerName={r.username} />}
    <group ref={group} position={r.pos}>
      <group
        position-x={remoteSeat?.x ?? 0}
        position-y={remoteSeat ? (remoteSeat.x !== 0 ? remoteSeat.y : SIT[vehicleKindOf(remoteCode)].y) : 0}
        position-z={remoteSeat?.z ?? 0}
        visible={remoteSeat ? remoteSeat.visible : true}
      >
        <Suspense fallback={null}>
          {/* server chưa gửi ngoại hình thì hiện nhân vật mặc định */}
          <PresetAvatar
            preset={r.look?.preset}
            colors={r.look?.colors ?? DEFAULT_COLORS}
            clip={onBench && !riding ? SIT_CLIP : riding || seated ? "driving" : moving ? (running ? "run" : "walk") : emote === "wave" ? "waving" : "idle"}
          />
        </Suspense>
      </group>
      {riding && <VehicleMesh kind={r.vehicle ?? "bicycle"} speed={moving ? 1 : 0} />}
      <primitive object={plate} position={[0, 1.95, 0]} />
      {marriage && spousePosition && <MarriageHearts ringCode={marriage.ringCode} inRange={() => {
        const spouse = spousePosition();
        return !!spouse && Math.hypot(r.pos.x - spouse.x, r.pos.z - spouse.z) <= marriage.heartRangeM;
      }} />}
      <OverheadBubble chat={chat} emote={emote} />
    </group>
    </>
  );
});

export function RemotePlayers({
  bridge,
  maxNear = 24,
  outdoors = false,
}: {
  bridge: GameBridge;
  maxNear?: number;
  outdoors?: boolean;
}) {
  // dữ liệu từng người giữ trong ref (cập nhật mỗi gói không vẽ lại React); `nearIds` chỉ đổi khi người vào/ra tầng gần
  const all = useRef(new Map<string, Remote>());
  const [nearIds, setNearIds] = useState<string[]>([]);
  const [selfMarriage, setSelfMarriage] = useState<RealtimeMarriage | null>(null);
  const [, redrawMarriage] = useState(0);
  const [bubbles, setBubbles] = useState<Record<string, string>>({});
  const [emotes, setEmotes] = useState<Record<string, EmoteCode>>({});
  const bubbleTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const emoteTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const nearSet = useMemo(() => new Set(nearIds), [nearIds]);
  const playerPos = usePlayerPos();
  const inst = useRef<THREE.InstancedMesh>(null);
  const midGeo = useMemo(
    () => new THREE.CapsuleGeometry(0.24, 0.95, 4, 8).translate(0, 0.75, 0),
    [],
  );
  useDispose(midGeo, (midGeo) => midGeo.dispose());

  useEffect(() => {
    const bt = bubbleTimers.current;
    const et = emoteTimers.current;
    return () => {
      bt.forEach(clearTimeout);
      bt.clear();
      et.forEach(clearTimeout);
      et.clear();
    };
  }, []);

  const clearPlayerVisuals = (playerId: string) => {
    const bt = bubbleTimers.current.get(playerId);
    if (bt) clearTimeout(bt);
    bubbleTimers.current.delete(playerId);
    const et = emoteTimers.current.get(playerId);
    if (et) clearTimeout(et);
    emoteTimers.current.delete(playerId);
    setBubbles((prev) => {
      if (!(playerId in prev)) return prev;
      const next = { ...prev };
      delete next[playerId];
      return next;
    });
    setEmotes((prev) => {
      if (!(playerId in prev)) return prev;
      const next = { ...prev };
      delete next[playerId];
      return next;
    });
  };

  const clearAllVisuals = () => {
    bubbleTimers.current.forEach(clearTimeout);
    bubbleTimers.current.clear();
    emoteTimers.current.forEach(clearTimeout);
    emoteTimers.current.clear();
    setBubbles({});
    setEmotes({});
  };

  const refresh = () => {
    const near = [...all.current.values()]
      .map((r) => ({
        id: r.playerId,
        d: Math.hypot(r.x - playerPos.x, r.y - playerPos.z),
      }))
      .filter((x) => x.d <= NEAR_R)
      .sort((a, b) => a.d - b.d)
      .slice(0, maxNear)
      .map((x) => x.id)
      .sort();
    setNearIds((prev) => (prev.join() === near.join() ? prev : near));
  };

  useEffect(
    () =>
      bridge.onCommand((c) => {
        const m = all.current;
        if (c.type === "remotes") {
          setSelfMarriage(c.selfMarriage ?? null);
          m.clear();
          clearAllVisuals();
          for (const p of c.players)
            m.set(p.playerId, { ...p, pos: new THREE.Vector3(p.x, 0, p.y), motionSpeed: WORLD_CONFIG.walkSpeed, updatedAt: performance.now() });
          refresh();
        } else if (c.type === "remoteMoved") {
          const cur = m.get(c.player.playerId);
          if (cur) {
            const now = performance.now();
            const dt = (now - cur.updatedAt) / 1000;
            const speed = dt > 0.03 && dt < 1 ? Math.hypot(c.player.x - cur.x, c.player.y - cur.y) / dt : 0;
            const marriageChanged = c.player.marriage !== undefined && c.player.marriage !== cur.marriage;
            const guildChanged =
              (c.player.guildTag !== undefined && c.player.guildTag !== cur.guildTag) ||
              (c.player.guildBadge !== undefined && c.player.guildBadge !== cur.guildBadge);
            const next = guildChanged ? { ...cur } : cur;
            Object.assign(next, c.player, { updatedAt: now, motionSpeed: speed > WORLD_CONFIG.walkSpeed * 1.3 ? WORLD_CONFIG.runSpeed : WORLD_CONFIG.walkSpeed });
            if (guildChanged) {
              m.set(next.playerId, next);
              setNearIds(ids => ids.includes(next.playerId) ? [...ids] : ids);
            }
            if (marriageChanged) redrawMarriage((n) => n + 1);
          }
          else
            m.set(c.player.playerId, {
              ...c.player,
              pos: new THREE.Vector3(c.player.x, 0, c.player.y),
              motionSpeed: WORLD_CONFIG.walkSpeed,
              updatedAt: performance.now(),
            });
          refresh();
        } else if (c.type === "remoteMarriage") {
          const r = m.get(c.playerId);
          if (c.playerId === "self") setSelfMarriage(c.marriage);
          else if (r) {
            r.marriage = c.marriage;
            redrawMarriage((n) => n + 1);
          }
        } else if (c.type === "remoteDespawn") {
          m.delete(c.playerId);
          clearPlayerVisuals(c.playerId);
          refresh();
        } else if (c.type === "clearChatVisuals") {
          clearAllVisuals();
        } else if (c.type === "chatBubble" && m.has(c.playerId)) {
          const prevT = bubbleTimers.current.get(c.playerId);
          if (prevT) clearTimeout(prevT);
          setBubbles((prev) => ({ ...prev, [c.playerId]: c.text }));
          bubbleTimers.current.set(
            c.playerId,
            setTimeout(() => {
              bubbleTimers.current.delete(c.playerId);
              setBubbles((prev) => {
                if (!(c.playerId in prev)) return prev;
                const next = { ...prev };
                delete next[c.playerId];
                return next;
              });
            }, c.durationMs ?? 5000),
          );
        } else if (c.type === "playEmote" && m.has(c.playerId)) {
          const prevT = emoteTimers.current.get(c.playerId);
          if (prevT) clearTimeout(prevT);
          setEmotes((prev) => ({ ...prev, [c.playerId]: c.code }));
          emoteTimers.current.set(
            c.playerId,
            setTimeout(() => {
              emoteTimers.current.delete(c.playerId);
              setEmotes((prev) => {
                if (!(c.playerId in prev)) return prev;
                const next = { ...prev };
                delete next[c.playerId];
                return next;
              });
            }, c.durationMs ?? 3000),
          );
        }
      }),
    [bridge, maxNear],
  ); // eslint-disable-line react-hooks/exhaustive-deps -- refresh chỉ đọc ref

  const since = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  useFrame((_, dt) => {
    if ((since.current += dt) >= 1) {
      since.current = 0;
      refresh();
    }
    const mesh = inst.current;
    if (!mesh) return;
    let count = 0;
    for (const r of all.current.values()) {
      if (nearSet.has(r.playerId)) continue;
      const dist = Math.hypot(r.x - playerPos.x, r.y - playerPos.z);
      if (dist > MID_R) continue;
      stepPos(r.pos, r, dt);
      r.pos.y = citySurfaceHeight(r.pos.x, r.pos.z) + 0.008;
      dummy.position.copy(r.pos);
      dummy.updateMatrix();
      mesh.setMatrixAt(count, dummy.matrix);
      mesh.setColorAt(count, color.set(r.look?.colors.top ?? lookOf(r.playerId).outfit.top.color));
      if (++count >= INST_CAP) break;
    }
    mesh.count = count;
    if (count > 0) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  });
  return (
    <>
      {nearIds.map((id) => {
        const r = all.current.get(id);
        return r ? (
          <RemoteAvatar key={id} r={r} chat={bubbles[id]} emote={emotes[id]} marriage={outdoors ? r.marriage : null}
            spousePosition={outdoors && r.marriage ? () => {
              if (selfMarriage?.spouseId === r.playerId) return playerPos;
              const spouse = all.current.get(r.marriage?.spouseId ?? "");
              return spouse?.marriage?.spouseId === r.playerId ? spouse.pos : undefined;
            } : undefined} />
        ) : null;
      })}
      <instancedMesh
        ref={inst}
        args={[midGeo, undefined, INST_CAP]}
        frustumCulled={false}
      >
        <meshStandardMaterial roughness={0.85} />
      </instancedMesh>
    </>
  );
}
