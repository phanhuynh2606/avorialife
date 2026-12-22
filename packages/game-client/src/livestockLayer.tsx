import { Billboard } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { LIVESTOCK_CONFIG } from "@avoria/game-config";
import { Suspense, memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import type { BarnStateView, GameBridge } from "./bridge";
import { Barn, barnFoot, COW_YARD, type BarnTier } from "./barns";
import { ChickenCoop, coopHalfSize } from "./coop";
import { FARM } from "./farm";
import { useFarmHover } from "./farm/FarmLabels";
import { makeRoam, newWalker, stepWalker, type Roam } from "./farm/herd-walk";
import { usePlayerPos } from "./hooks/use-player-pos";
import { barnFeet, farmYardObstacles, type BarnTiers } from "./player-walk";
import { FarmAnimal, FarmAnimalBatch, isFarmAnimalSpecies, type AnimalSpecies, type FarmAnimalPlacement } from "./FarmAnimal";

type BarnKey = "CHICKEN" | "COW" | "PIG";
const NAME: Record<BarnKey, string> = { CHICKEN: "Chuồng gà", COW: "Chuồng bò", PIG: "Chuồng heo" };
const ICON: Record<BarnKey, string> = { CHICKEN: "🐔", COW: "🐄", PIG: "🐖" };

/** Biển gỗ chữ vẽ bằng canvas, luôn quay về camera; đặt trên cọc để đọc được từ xa. */
const signTex = new Map<string, THREE.CanvasTexture>();
function signTexture(lines: string[], hot: boolean) {
  const key = lines.join("|") + hot;
  let t = signTex.get(key);
  if (t) return t;
  // canvas 2x để chữ nét khi biển to; dòng 2 cỡ gần bằng dòng 1 cho đọc được từ xa
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 400;
  const g = c.getContext("2d")!;
  g.fillStyle = "#5e3a1c";
  g.beginPath();
  g.roundRect(6, 6, 1012, 388, 48);
  g.fill();
  g.fillStyle = hot ? "#ffe39a" : "#f3dcae";
  g.beginPath();
  g.roundRect(30, 30, 964, 340, 34);
  g.fill();
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#3e250f";
  g.font = "900 120px system-ui, sans-serif";
  g.fillText(lines[0]!, 512, lines[1] ? 140 : 200, 920);
  if (lines[1]) {
    g.font = "800 84px system-ui, sans-serif";
    g.fillStyle = hot ? "#b5470f" : "#6a4a20";
    g.fillText(lines[1], 512, 280, 920);
  }
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  signTex.set(key, t);
  return t;
}

export function Sign({ at, lines, hot = false, height = 2.2, scale = 1 }: { at: [number, number, number]; lines: string[]; hot?: boolean; height?: number; scale?: number }) {
  const tex = useMemo(() => signTexture(lines, hot), [lines, hot]);
  return (
    <group position={at} scale={scale}>
      <mesh position={[0, height / 2, 0]} castShadow>
        <cylinderGeometry args={[0.05, 0.06, height, 6]} />
        <meshStandardMaterial color="#7a4e28" roughness={0.9} />
      </mesh>
      <Billboard position={[0, height + 0.5, 0]}>
        <mesh>
          <planeGeometry args={[2.8, 1.1]} />
          <meshBasicMaterial map={tex} transparent toneMapped={false} />
        </mesh>
      </Billboard>
    </group>
  );
}

/** Bản mờ của chuồng (kiểu game xây dựng): clone vật liệu rồi cho trong suốt; khoá thì ngả xám. */
function Ghost({ locked, children }: { locked: boolean; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    ref.current?.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = (Array.isArray(m.material) ? m.material[0] : m.material)!.clone() as THREE.MeshStandardMaterial;
      mat.transparent = true;
      mat.opacity = locked ? 0.22 : 0.38;
      mat.depthWrite = false;
      if (locked) mat.color = new THREE.Color("#9a9a9a");
      else mat.emissive = new THREE.Color("#5a4a10");
      m.material = mat;
      m.castShadow = false;
      m.raycast = () => undefined; // bấm xuyên qua bản mờ vào nền/biển
    });
  }, [locked]);
  return <group ref={ref}>{children}</group>;
}

/** Đất chừa sẵn dạng chưa xây: nền đất san phẳng, cọc gỗ/tre rào dây quanh nền, đá kê móng & vật liệu chờ dựng. */
export function Lot({ foot, locked }: { foot: [number, number, number, number]; locked: boolean }) {
  const [x0, z0, x1, z1] = foot;
  const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const stakes: [number, number][] = [];
  for (let k = 0; k <= 4; k++) stakes.push([x0 + (w * k) / 4, z0], [x0 + (w * k) / 4, z1]);
  for (let k = 1; k < 3; k++) stakes.push([x0, z0 + (d * k) / 3], [x1, z0 + (d * k) / 3]);
  const corners: [number, number][] = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]];
  return (
    <group>
      {/* mặt bấm vô hình phủ cả nền để bấm đâu trong ô cũng mở bảng chuồng */}
      <mesh position={[cx, 0.3, cz]} visible={false}>
        <boxGeometry args={[w, 0.6, d]} />
      </mesh>
      {/* nền đất san phẳng đánh dấu khu đất chuồng chưa xây */}
      <mesh position={[cx, 0.015, cz]} receiveShadow>
        <boxGeometry args={[Math.max(0.5, w - 0.12), 0.03, Math.max(0.5, d - 0.12)]} />
        <meshStandardMaterial color={locked ? "#a7997e" : "#be9b68"} roughness={0.98} />
      </mesh>
      {/* 4 cọc góc + đá kê móng thô */}
      {corners.map(([x, z], i) => (
        <group key={`c${i}`} position={[x, 0, z]}>
          <mesh position={[0, 0.08, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.26, 0.16, 0.26]} />
            <meshStandardMaterial color="#969288" roughness={0.95} />
          </mesh>
          <mesh position={[0, 0.34, 0]} castShadow>
            <boxGeometry args={[0.1, 0.68, 0.1]} />
            <meshStandardMaterial color="#8f6338" roughness={0.9} />
          </mesh>
        </group>
      ))}
      {stakes.map(([x, z], i) => (
        <mesh key={i} position={[x, 0.24, z]} castShadow>
          <cylinderGeometry args={[0.032, 0.038, 0.48, 5]} />
          <meshStandardMaterial color="#b89a50" roughness={0.9} />
        </mesh>
      ))}
      {/* dây căng rào quanh cọc */}
      {[[cx, z0, w, 0], [cx, z1, w, 0], [x0, cz, d, Math.PI / 2], [x1, cz, d, Math.PI / 2]].map(([x, z, len, r], i) => (
        <mesh key={`r${i}`} position={[x!, 0.4, z!]} rotation={[0, r!, Math.PI / 2]}>
          <cylinderGeometry args={[0.01, 0.01, len!, 4]} />
          <meshStandardMaterial color={locked ? "#c4b698" : "#e05a3a"} roughness={0.75} />
        </mesh>
      ))}
      {/* bó gỗ/ván xếp sẵn ở góc: thể hiện khu đang chờ thi công */}
      {(() => {
        const pw = Math.min(1.15, Math.max(0.45, w * 0.55));
        return (
          <group position={[x0 + pw * 0.65, 0, z1 - 0.45]}>
            {[0, 1, 2].map((k) => (
              <mesh key={k} position={[0, 0.06 + k * 0.09, 0]} rotation-y={k * 0.12} castShadow receiveShadow>
                <boxGeometry args={[pw, 0.075, 0.2]} />
                <meshStandardMaterial color={k % 2 ? "#c48a50" : "#a8743e"} roughness={0.9} />
              </mesh>
            ))}
            {!locked && w > 1.8 && (
              <mesh position={[pw * 0.8, 0.22, 0.05]} rotation-z={Math.PI / 2} castShadow>
                <cylinderGeometry args={[0.22, 0.22, 0.45, 10]} />
                <meshStandardMaterial color="#e2c25a" roughness={1} />
              </mesh>
            )}
          </group>
        );
      })()}
    </group>
  );
}

/** Rải con vật thành lưới trong vùng [x0,z0,x1,z1], hướng lệch nhau cho tự nhiên. */
interface FarmHerdProps {
  /** Vùng đi dạo (toạ độ chuồng); bỏ trống thì đàn đứng tại chỗ. */
  roam?: Roam;
  /** Số con ra ngoài cổng; vùng không có cổng thì cả đàn đi trong sân. */
  roamers?: number;
  speed?: number;
  body?: number;
  species: string[];
  scales?: number[];
  area: [number, number, number, number];
  fullDetail?: boolean;
  /** Ban đêm: cả đàn nằm ngủ tại chỗ, không đi lại/mổ. */
  sleeping?: boolean;
}

const ANIMATED_PER_HERD = 5;
const ANIMAL_DETAIL_ENTER_M = 13;
const ANIMAL_DETAIL_EXIT_M = 15;

export function FarmHerd({ species, scales, area, fullDetail = false, sleeping = false, roam, roamers = 0, speed = 0.45, body = 0.45 }: FarmHerdProps) {
  const root = useRef<THREE.Group>(null);
  const player = usePlayerPos();
  const scare = useMemo(() => new THREE.Vector3(), []);
  const night = useRef(sleeping);
  night.current = sleeping;
  const checkIn = useRef(0);
  const localCamera = useMemo(() => new THREE.Vector3(), []);
  const [near, setNear] = useState<number[]>([]);
  const [x0, z0, x1, z1] = area;
  const lattice = useMemo(() => {
    const cols = Math.max(1, Math.ceil(Math.sqrt(species.length * ((x1 - x0) / Math.max(0.1, z1 - z0)))));
    const rows = Math.ceil(species.length / cols);
    return species.map((_, i) => {
      const x = x0 + ((i % cols + 0.5) / cols) * (x1 - x0);
      const z = z0 + ((Math.floor(i / cols) + 0.5) / rows) * (z1 - z0);
      return { x, z, pace: Math.min(0.32, ((x1 - x0) / cols) * 0.22, ((z1 - z0) / rows) * 0.22) };
    });
  }, [species, x0, z0, x1, z1]);
  // Không phụ thuộc `sleeping`: trời tối thì con đang ở ngoài tự đi về, không nhảy vị trí.
  const walkers = useMemo(
    () => (roam?.cells.length ? lattice.slice(0, roamers).map(({ x, z }, i) => newWalker(roam, i, [x, z], night.current)) : []),
    [lattice, roam, roamers],
  );
  const animals = useMemo(() => {
    return species.flatMap((s, i) => {
      if (!isFarmAnimalSpecies(s)) return [];
      const { x, z, pace } = lattice[i]!;
      const bird = s === "CHICKEN" || s === "DUCK";
      const at: FarmAnimalPlacement["at"] = [x, 0, z];
      const action: "eat" | "idle" | "sleep" = sleeping ? "sleep" : bird && i % 3 === 2 ? "eat" : "idle";
      return [{
        i, species: s, at, walker: walkers[i], turn: (i * 2.3) % (Math.PI * 2),
        scale: scales?.[i],
        phase: i * 1.7,
        pace: !sleeping && !walkers[i] && bird && i % 3 === 1 ? pace : 0,
        action,
      }];
    });
  }, [species, scales, lattice, walkers, sleeping]);

  useFrame((_, dt) => {
    if (!roam || !root.current || !walkers.length) return;
    root.current.worldToLocal(scare.set(player.x, 0, player.z));
    for (const walker of walkers)
      stepWalker(walker, roam, { dt: Math.min(dt, 0.1), speed, body, others: walkers, goHome: sleeping, scare });
  });

  useFrame(({ camera }, dt) => {
    if (fullDetail || !root.current || !animals.length) return;
    checkIn.current -= dt;
    if (checkIn.current > 0) return;
    checkIn.current = 0.25;
    root.current.worldToLocal(camera.getWorldPosition(localCamera));
    const next = animals
      .map(({ at: [ax, y, az], walker, i }) => {
        const x = walker?.x ?? ax, z = walker?.z ?? az;
        const distance = Math.hypot(localCamera.x - x, localCamera.y - y, localCamera.z - z);
        const detailed = near.includes(i);
        return { i, distance, detailed, priority: detailed ? distance - 1 : distance };
      })
      .filter(({ distance, detailed }) => distance <= (detailed ? ANIMAL_DETAIL_EXIT_M : ANIMAL_DETAIL_ENTER_M))
      // Giữ con đang vẽ chi tiết nếu con kế bên chỉ gần hơn chút ít khi camera xoay.
      .sort((a, b) => a.priority - b.priority)
      .slice(0, ANIMATED_PER_HERD)
      .map(({ i }) => i)
      .sort((a, b) => a - b);
    if (next.length !== near.length || next.some((id, index) => id !== near[index])) setNear(next);
  });

  const { animated, batches } = useMemo(() => {
    const animated: typeof animals = [];
    const batches = new Map<AnimalSpecies, { placements: FarmAnimalPlacement[]; capacity: number }>();
    for (const animal of animals) {
      const group = batches.get(animal.species) ?? { placements: [], capacity: 0 };
      batches.set(animal.species, group);
      group.capacity++;
      if (fullDetail || near.includes(animal.i)) {
        animated.push(animal);
      } else {
        group.placements.push(animal);
      }
    }
    return { animated, batches };
  }, [animals, fullDetail, near]);

  return (
    <group ref={root}>
      {animated.map(({ i, ...props }) => (
        <Suspense key={i} fallback={null}><FarmAnimal {...props} /></Suspense>
      ))}
      {[...batches].filter(([, group]) => group.placements.length > 0).map(([species, group]) => (
        <Suspense key={species} fallback={null}><FarmAnimalBatch species={species} sleeping={sleeping} {...group} /></Suspense>
      ))}
    </group>
  );
}

function Clickable({ bridge, barn, children }: { bridge: GameBridge; barn: BarnKey; children: ReactNode }) {
  const hover = useFarmHover(NAME[barn]);
  return (
    <group
      onClick={(e) => {
        e.stopPropagation();
        hover.clear();
        bridge.emit({ type: "openBarn", barn });
      }}
      onPointerMove={hover.show}
      onPointerOut={hover.clear}
    >
      {children}
    </group>
  );
}

/** Bãi thả của gà vịt: góc chăn nuôi bên phải lối giữa, chừa chuồng, rơm, bụi tre và rào; toạ độ theo chuồng gà. */
function coopRoam(tiers: BarnTiers): Roam {
  const [cx, , cz] = FARM.coop;
  const gap = 0.35;
  const feet = barnFeet(tiers);
  const yard = farmYardObstacles();
  const free = (lx: number, lz: number) => {
    const x = lx + cx, z = lz + cz;
    const inRect = ([x0, z0, x1, z1]: readonly [number, number, number, number]) => x > x0 - gap && x < x1 + gap && z > z0 - gap && z < z1 + gap;
    return !feet.some(inRect) && !yard.some((item) => (item.kind === "rect" ? inRect(item.rect) : Math.hypot(x - item.x, z - item.z) < item.r + gap));
  };
  const [, hd] = coopHalfSize(tiers.CHICKEN ?? 1);
  return makeRoam([2.3 - cx, 2.3 - cz, 21 - cx, 17 - cz], free, [0, hd + 0.6]);
}

/** Sân rào của bò, lợn: chỉ đi trong phần trống, không chui vào máng hay vách. */
function penRoam(kind: "cow" | "pig", tier: BarnTier): Roam {
  const [x0, z0, x1, z1] = barnFoot(kind, tier);
  return kind === "cow"
    ? makeRoam([x0 + 1, z1 - COW_YARD[tier], x1 - 1, z1 - 1], () => true)
    : makeRoam([x0 + 0.8, z0 + 1.5, x1 - 0.8, z1 - 0.7], () => true);
}
/** Số con đi dạo cùng lúc trong sân, còn lại nghỉ dưới mái. */
const ROAMERS = { COW: 2, PIG: 3 } as const;

/**
 * Chuồng theo dữ liệu thật (setBarns): chưa đủ cấp = nền đất + biển khoá; đủ cấp chưa dựng = nền + biển "bấm để dựng";
 * đã dựng = chuồng đúng bậc + con vật đang nuôi, còn chỗ thì biển gợi ý mua. Thăm vườn bạn: chỉ vẽ chuồng của họ.
 */
export const LivestockLayer = memo(function LivestockLayer({ bridge, sleeping = false }: { bridge: GameBridge; sleeping?: boolean }) {
  const [st, setSt] = useState<{ level: number; barns: BarnStateView[]; visit: boolean } | null>(null);
  useEffect(() => bridge.onCommand((c) => { if (c.type === "setBarns") setSt(c); }), [bridge]);
  const tierKey = JSON.stringify(Object.fromEntries(st?.barns.map((b) => [b.type, b.tier]) ?? []));
  const roams = useMemo(() => {
    const tiers = JSON.parse(tierKey) as BarnTiers;
    return { CHICKEN: coopRoam(tiers), COW: penRoam("cow", tiers.COW ?? 1), PIG: penRoam("pig", tiers.PIG ?? 1) };
  }, [tierKey]);
  if (!st) return null;
  return (
    <>
      {(["CHICKEN", "COW", "PIG"] as const).map((type) => {
        const cfg = LIVESTOCK_CONFIG[type];
        const b = st.barns.find((x) => x.type === type);
        const tier = Math.min(3, Math.max(1, b?.tier ?? 1)) as 1 | 2 | 3;
        const pos = type === "CHICKEN" ? FARM.coop : type === "COW" ? FARM.cowBarn : FARM.pigSty;
        const rotY = type === "COW" ? Math.PI : 0;
        // vùng chuồng (toạ độ trong chuồng) để đặt nền, con vật, biển
        let foot: [number, number, number, number];
        if (type === "CHICKEN") {
          const [hw, hd] = coopHalfSize(tier);
          foot = [-hw, -hd, hw, hd];
        } else foot = barnFoot(type === "COW" ? "cow" : "pig", tier);
        // biển cắm giữa mặt trước chuồng: nhìn là biết biển của chuồng nào
        // chuồng gà cắm lệch phải để không chắn cổng gà ra vào
        const signAt: [number, number, number] = [type === "CHICKEN" ? foot[2] - 0.8 : (foot[0] + foot[2]) / 2, 0, foot[3] + 0.35];
        if (!b) {
          if (st.visit) return null;
          const locked = st.level < cfg.unlockLevel;
          return (
            <Clickable key={type} bridge={bridge} barn={type}>
              {!locked && (
                <Ghost locked={false}>
                  {type === "CHICKEN" ? <ChickenCoop position={pos} tier={1} /> : <Barn kind={type === "COW" ? "cow" : "pig"} tier={1} position={pos} rotY={rotY} />}
                </Ghost>
              )}
              <group position={pos} rotation-y={rotY}>
                <Lot foot={foot} locked={locked} />
                <Sign at={signAt} hot={!locked}
                  lines={locked ? [`🔒 ${NAME[type]}`, `Chưa xây · Cấp ${cfg.unlockLevel}`] : [`${ICON[type]} ${NAME[type]}`, "Bấm để dựng chuồng"]} />
              </group>
            </Clickable>
          );
        }
        const cap = cfg.tiers?.find((t) => t.tier === b.tier)?.capacity ?? 0;
        const inset = type === "CHICKEN" ? 0.6 : 0.45;
        const area: [number, number, number, number] = [foot[0] + inset, foot[1] + inset, foot[2] - inset, foot[3] - inset];
        return (
          <Clickable key={type} bridge={bridge} barn={type}>
            {type === "CHICKEN" ? <ChickenCoop position={pos} tier={tier} feedRatio={b.feedRatio} open={!sleeping} /> : <Barn kind={type === "COW" ? "cow" : "pig"} tier={tier} position={pos} rotY={rotY} feedRatio={b.feedRatio} />}
            <group position={pos} rotation-y={rotY}>
              {/* Nền đất chuồng gà cao 0.08 m (coop.tsx), nền chuồng bò/lợn 0.04 m (barns.tsx) — nâng đàn lên mặt nền để khỏi lún chân. */}
              <group position-y={type === "CHICKEN" ? 0.08 : 0.04}>
                <FarmHerd species={b.animals} scales={b.scales} area={area} sleeping={sleeping} roam={roams[type]}
                  roamers={type === "CHICKEN" ? Math.ceil(b.animals.length / 2) : ROAMERS[type]}
                  speed={type === "CHICKEN" ? 0.45 : 0.4} body={type === "CHICKEN" ? 0.45 : type === "COW" ? 1.7 : 0.9} />
              </group>
              {!st.visit && b.animals.length < cap && (
                <Sign at={signAt} hot
                  lines={b.animals.length ? [`${ICON[type]} Còn ${cap - b.animals.length} chỗ`, "Bấm để mua thêm"] : [`${ICON[type]} Chuồng trống`, "Bấm để mua con giống"]} />
              )}
            </group>
          </Clickable>
        );
      })}
    </>
  );
});
