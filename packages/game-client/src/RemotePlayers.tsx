// Người chơi khác ngoài phố: 3 tầng LOD (≤ 25 m Character đủ, 25–60 m 1 InstancedMesh tô màu áo, > 60 m ẩn).
// shortcut: server chưa gửi ngoại hình người khác → chọn mẫu theo mã người chơi.
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { WORLD_CONFIG } from "@avoria/game-config";
import type { GameBridge, RemotePlayerView } from "./bridge";
import { Character, SAMPLE_LOOKS } from "./character";
import { namePlate } from "./npcs";
import { BicycleMesh, usePlayerPos } from "./player";

const NEAR_R = 25,
  MID_R = 60,
  INST_CAP = 200;
// xa quá ngần này (dịch chuyển, đổi zone, mất gói lâu) thì đặt thẳng tới chỗ mới thay vì trượt dài
const TELEPORT = 6;

type Remote = RemotePlayerView & { pos: THREE.Vector3 };

const lookOf = (id: string) => SAMPLE_LOOKS[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % SAMPLE_LOOKS.length]!;

function stepPos(pos: THREE.Vector3, r: RemotePlayerView, dt: number) {
  const dx = r.x - pos.x,
    dz = r.y - pos.z,
    d = Math.hypot(dx, dz);
  if (d > TELEPORT) pos.set(r.x, 0, r.y);
  else if (d > 0.02) {
    const baseSpeed = r.riding ? WORLD_CONFIG.bicycleSpeed : WORLD_CONFIG.walkSpeed;
    const step = Math.min(d, baseSpeed * 1.25 * Math.min(dt, 0.05));
    pos.x += (dx / d) * step;
    pos.z += (dz / d) * step;
  }
  return { dx, dz, d };
}

const RemoteAvatar = memo(function RemoteAvatar({ r }: { r: Remote }) {
  const group = useRef<THREE.Group>(null);
  const [moving, setMoving] = useState(false);
  const plate = useMemo(() => namePlate(r.username, ""), [r.username]);
  useEffect(() => () => {
    plate.material.map?.dispose();
    plate.material.dispose();
  }, [plate]);
  const look = lookOf(r.playerId);
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    const { dx, dz, d } = stepPos(g.position, r, dt);
    r.pos.copy(g.position);
    if (d > 0.02) g.rotation.y = Math.atan2(dx, dz);
    const go = d > 0.05;
    if (go !== moving) setMoving(go);
  });
  return (
    <group ref={group} position={r.pos}>
      <group position-y={r.riding ? 0.28 : 0}>
        <Character appearance={look.appearance} outfit={look.outfit} action={r.riding ? "idle" : moving ? "walk" : "idle"} speed={WORLD_CONFIG.walkSpeed} />
      </group>
      {r.riding && <BicycleMesh />}
      <primitive object={plate} position={[0, 1.95, 0]} />
    </group>
  );
});

export function RemotePlayers({ bridge, maxNear = 24 }: { bridge: GameBridge; maxNear?: number }) {
  // dữ liệu từng người giữ trong ref (cập nhật mỗi gói không vẽ lại React); `nearIds` chỉ đổi khi người vào/ra tầng gần
  const all = useRef(new Map<string, Remote>());
  const [nearIds, setNearIds] = useState<string[]>([]);
  const nearSet = useMemo(() => new Set(nearIds), [nearIds]);
  const playerPos = usePlayerPos();
  const inst = useRef<THREE.InstancedMesh>(null);
  const midGeo = useMemo(() => new THREE.CapsuleGeometry(0.24, 0.95, 4, 8).translate(0, 0.75, 0), []);
  useEffect(() => () => midGeo.dispose(), [midGeo]);

  const refresh = () => {
    const near = [...all.current.values()]
      .map((r) => ({ id: r.playerId, d: Math.hypot(r.x - playerPos.x, r.y - playerPos.z) }))
      .filter((x) => x.d <= NEAR_R)
      .sort((a, b) => a.d - b.d)
      .slice(0, maxNear)
      .map((x) => x.id)
      .sort();
    setNearIds((prev) => (prev.join() === near.join() ? prev : near));
  };
  useEffect(() => bridge.onCommand((c) => {
    const m = all.current;
    if (c.type === "remotes") {
      m.clear();
      for (const p of c.players) m.set(p.playerId, { ...p, pos: new THREE.Vector3(p.x, 0, p.y) });
    } else if (c.type === "remoteMoved") {
      const cur = m.get(c.player.playerId);
      if (cur) Object.assign(cur, c.player);
      else m.set(c.player.playerId, { ...c.player, pos: new THREE.Vector3(c.player.x, 0, c.player.y) });
    } else if (c.type === "remoteDespawn") m.delete(c.playerId);
    else return;
    refresh();
  }), [bridge, maxNear]); // eslint-disable-line react-hooks/exhaustive-deps -- refresh chỉ đọc ref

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
      dummy.position.copy(r.pos);
      dummy.updateMatrix();
      mesh.setMatrixAt(count, dummy.matrix);
      mesh.setColorAt(count, color.set(lookOf(r.playerId).outfit.top.color));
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
        return r ? <RemoteAvatar key={id} r={r} /> : null;
      })}
      <instancedMesh ref={inst} args={[midGeo, undefined, INST_CAP]} frustumCulled={false}>
        <meshStandardMaterial roughness={0.85} />
      </instancedMesh>
    </>
  );
}
