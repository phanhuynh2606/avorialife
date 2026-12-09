// Cung Giải Trí trong nhà 40 × 30 m: mỗi trò một bàn thật (mặt bàn vẽ đúng kiểu bàn cờ/bài), biển tên treo trên bàn.
// Đứng gần bàn bấm E mở sảnh minigame chọn sẵn trò đó; gần quầy anh Phúc bấm E mở sảnh chung; ra cửa thì về phố.
import { useGLTF, useTexture } from "@react-three/drei";
import { useFrame, type ThreeElements } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three/webgpu";
import { GAME_HALL_ASSETS } from "@avoria/assets-manifest";
import { INTERIORS, MINIGAME_CONFIG, flightPoint, floorFlights, hallFloorHeight, hallStairDirection, type GameHallDef, type GameTable } from "@avoria/game-config";
import type { TableSummary } from "@avoria/contracts";
import { CONTEXT_ACTION, type GameBridge } from "../bridge";
import { useContextInteraction } from "../hooks/use-context-interaction";
import { useDispose } from "../hooks/use-dispose";
import { NpcModel } from "../npcs";
import { RemotePlayers } from "../RemotePlayers";
import { BLOCK, KeyPrompt, WALL_H, ZoneSign, useKeyE, useRoomDoor } from "./shell";
import { TABLE_SEATS, TOP, chairAt, setHallSeats } from "./hall-seats";

// đứng trong bán kính này quanh tâm bàn (tính từ mép ghế) thì bàn sáng gợi ý
const NEAR = { board: 2.6, round: 3, big: 4.4 } as const;
const TABLE_H = 0.78;
const TABLE_TEXTURES = [GAME_HALL_ASSETS.wood, GAME_HALL_ASSETS.felt];

type Draw = (g: CanvasRenderingContext2D, n: number) => void;
const grid = (bg: string, line: string, cols: number, rows: number): Draw => (g, n) => {
  g.fillStyle = bg;
  g.fillRect(0, 0, n, n);
  g.strokeStyle = line;
  g.lineWidth = 3;
  const m = n * 0.08;
  for (let i = 0; i <= cols; i++) g.strokeRect(m + ((n - 2 * m) * i) / cols, m, 0, n - 2 * m);
  for (let j = 0; j <= rows; j++) g.strokeRect(m, m + ((n - 2 * m) * j) / rows, n - 2 * m, 0);
};
// mặt bàn từng trò: đủ nhận ra từ xa, không cần đúng thế cờ
const FACE: Record<string, Draw> = {
  cotuong: grid("#e8c88a", "#6b3a1a", 8, 9),
  caro: grid("#f4f1e6", "#7a8fa8", 12, 12),
  cothu: grid("#9fcf7a", "#2f6b3a", 7, 9),
  bantau: grid("#2d6fa8", "#cfe6ff", 10, 10),
  covua: (g, n) => {
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      g.fillStyle = (i + j) % 2 ? "#7a4e2d" : "#f0d9b5";
      g.fillRect((i * n) / 8, (j * n) / 8, n / 8, n / 8);
    }
  },
  cangua: (g, n) => {
    ["#d23a2e", "#2f7fd0", "#e8b92a", "#3a9a4a"].forEach((c, i) => {
      g.fillStyle = c;
      g.fillRect((i % 2) * (n / 2), Math.floor(i / 2) * (n / 2), n / 2, n / 2);
    });
    g.fillStyle = "#f6f1e4";
    g.fillRect(n * 0.4, 0, n * 0.2, n);
    g.fillRect(0, n * 0.4, n, n * 0.2);
  },
  oanquan: (g, n) => {
    g.fillStyle = "#c79a5c";
    g.fillRect(0, 0, n, n);
    g.fillStyle = "#7a5230";
    for (let i = 0; i < 5; i++) for (const y of [0.38, 0.62]) {
      g.beginPath();
      g.arc(n * (0.22 + i * 0.14), n * y, n * 0.055, 0, Math.PI * 2);
      g.fill();
    }
    for (const x of [0.08, 0.92]) {
      g.beginPath();
      g.ellipse(n * x, n * 0.5, n * 0.06, n * 0.14, 0, 0, Math.PI * 2);
      g.fill();
    }
  },
  typhu: (g, n) => {
    g.fillStyle = "#d8ecd0";
    g.fillRect(0, 0, n, n);
    const cols = ["#d23a2e", "#e8b92a", "#3a9a4a", "#2f7fd0", "#8a4fc0", "#e07a2a"];
    const s = n / 11;
    for (let i = 0; i < 40; i++) {
      const side = Math.floor(i / 10), k = i % 10;
      // 40 ô chạy quanh viền theo chiều kim đồng hồ
      const x = [k, 10, 10 - k, 0][side]!, y = [0, k, 10, 10 - k][side]!;
      g.fillStyle = "#fffaf0";
      g.fillRect(x * s + 2, y * s + 2, s - 4, s - 4);
      g.fillStyle = cols[i % 6]!;
      g.fillRect(x * s + 2, y * s + 2, s - 4, s * 0.25);
    }
    g.fillStyle = "#a3262a";
    g.font = `900 ${n * 0.09}px 'Be Vietnam Pro', sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("TỶ PHÚ", n / 2, n / 2);
  },
};

function faceTexture(t: GameTable) {
  const draw = FACE[t.game];
  if (!draw) return null;
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  draw(c.getContext("2d")!, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Đồ nội thất từ Hotel Casino kit của Polyfork (low-poly, màu theo đỉnh, kích thước mét thật): public/models/polyfork/casino-*.glb
type Prop = "chair" | "urn-palm" | "velvet-rope";
const url = (n: Prop) => `/models/polyfork/casino-${n}.glb`;

function Model({ name, ...rest }: { name: Prop } & ThreeElements["group"]) {
  const { scene } = useGLTF(url(name), false, true);
  const obj = useMemo(() => scene.clone(), [scene]);
  return <primitive object={obj} {...rest} />;
}

/** Ghế bàn chơi quay mặt vào tâm bàn (mẫu nhìn về +Z). */
const Chair = ({ a, r }: { a: number; r: number }) => <Model name="chair" position={[Math.sin(a) * r, 0, Math.cos(a) * r]} rotation-y={a + Math.PI} />;

/** Bàn minigame thật đang gắn ở bàn 3D này (đã lọc theo phòng); undefined = trống. */
type TableStat = TableSummary;

const ECONOMY_LABEL: Record<TableSummary["economy"], string> = { free_chips: "Chơi vui", ticket: "Vé", xu_reward: "Thưởng Xu", xu_wager: "Cược" };
const statText = (s?: TableStat) => {
  if (!s) return "Trống · bấm E mở bàn";
  const eco = s.economy === "xu_wager" ? `Cược 🪙${s.stake}` : ECONOMY_LABEL[s.economy];
  return `${eco} · ${s.filled}/${s.seats} ghế · ${s.status === "playing" ? "Đang chơi" : "Đang chờ"}`;
};

/** Dòng trạng thái dưới tên bàn: nền tối, chữ màu theo tình trạng (xanh = có bàn chờ, vàng = đang chơi, xám = trống). */
function StatusSign({ text, color, h, size }: { text: string; color: string; h: number; size: number }) {
  const sprite = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 2048;
    c.height = 256;
    const g = c.getContext("2d")!;
    g.scale(4, 4);
    g.fillStyle = "rgba(20,20,26,0.85)";
    g.beginPath();
    g.roundRect(4, 4, 504, 56, 12);
    g.fill();
    g.fillStyle = color;
    g.font = "700 30px 'Be Vietnam Pro', sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, 256, 34, 490);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.generateMipmaps = true;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true }));
    sp.scale.set(size, size / 8, 1);
    return sp;
  }, [text, color, size]);
  useDispose(sprite, (sp) => {
    sp.material.map?.dispose();
    sp.material.dispose();
  });
  return <primitive object={sprite} position={[0, h, 0]} />;
}

function Table({ t, near, stat }: { t: GameTable; near: boolean; stat?: TableStat }) {
  const waiting = stat?.status === "waiting";
  const live = waiting ? "#7dff9a" : stat ? "#ffd36a" : "#b9b4aa";
  const tex = useMemo(() => faceTexture(t), [t]);
  useDispose(tex, (x) => x?.dispose());
  const top = TOP[t.kind];
  const round = t.kind === "round";
  const featured = t.kind === "big";
  const felt = t.game === "baucua" ? "#8a1f24" : "#1f6a43";
  const [wood, feltMap] = useTexture(TABLE_TEXTURES);
  useEffect(() => {
    for (const map of [wood, feltMap]) {
      if (map && map.colorSpace !== THREE.SRGBColorSpace) {
        map.colorSpace = THREE.SRGBColorSpace;
        map.needsUpdate = true;
      }
    }
  }, [wood, feltMap]);
  return (
    <group position={[t.x, 0, t.y]}>
      {round ? (
        <mesh position-y={TABLE_H} castShadow receiveShadow>
          <cylinderGeometry args={[top / 2, top / 2, 0.08, 40]} />
          <meshStandardMaterial map={feltMap} color={felt} roughness={0.97} />
        </mesh>
      ) : (
        <>
          <mesh position-y={TABLE_H - 0.03} castShadow receiveShadow>
            <boxGeometry args={[top + 0.23, 0.10, top + 0.23]} />
            <meshStandardMaterial map={wood} color="#90603d" roughness={0.63} />
          </mesh>
          <mesh position-y={TABLE_H + 0.03} rotation-x={-Math.PI / 2}>
            <planeGeometry args={[top, top]} />
            <meshStandardMaterial map={tex} roughness={0.87} />
          </mesh>
        </>
      )}
      {round && (
        <mesh position-y={TABLE_H + 0.04} rotation-x={Math.PI / 2}>
          <torusGeometry args={[top / 2, 0.063, 6, 40]} />
          <meshStandardMaterial map={wood} color="#916342" roughness={0.63} />
        </mesh>
      )}
      {/* bài úp giữa bàn / 3 xúc xắc Bầu Cua */}
      {round &&
        [0, 1, 2].map((i) => (
          <mesh key={i} position={[(i - 1) * 0.35, TABLE_H + 0.06 + (t.game === "baucua" ? 0.1 : 0), 0]} rotation-y={i * 0.4}>
            <boxGeometry args={t.game === "baucua" ? [0.22, 0.22, 0.22] : [0.18, 0.02, 0.26]} />
            <meshStandardMaterial color={t.game === "baucua" ? "#f6f1e4" : "#c8342b"} />
          </mesh>
        ))}
      <mesh position-y={TABLE_H / 2}>
        <cylinderGeometry args={[0.1, round ? 0.4 : 0.3, TABLE_H, 12]} />
        <meshStandardMaterial map={wood} color="#70492e" roughness={0.7} />
      </mesh>
      {Array.from({ length: TABLE_SEATS[t.kind] }, (_, i) => (
        <Chair key={i} {...chairAt(t, i)} />
      ))}
      {(!featured || near || stat) && (
        <ZoneSign name={MINIGAME_CONFIG.games[t.game]?.name ?? t.game} x={0} y={0} h={4.05} size={featured ? 3.6 : 2.4} />
      )}
      {(near || stat) && <StatusSign text={statText(stat)} color={live} h={3.68} size={featured ? 3.6 : 2.6} />}
      {near && <KeyPrompt y={2.1} text="Chơi" />}
    </group>
  );
}

function HallArchitecture({ room, def, onReady }: { room: number; def: GameHallDef; onReady: () => void }) {
  const { scene } = useGLTF(GAME_HALL_ASSETS.floors[room - 1] ?? GAME_HALL_ASSETS.floors[0], false, true);
  useTexture(TABLE_TEXTURES);
  useEffect(onReady, [scene, onReady]);
  const model = useMemo(() => {
    const clone = scene.clone();
    clone.traverse((object) => {
      if (object instanceof THREE.Mesh) object.receiveShadow = true;
    });
    return clone;
  }, [scene]);
  const { w, d, door, counter } = def;
  return (
    <>
      <primitive object={model} />
      {/* Các mesh này dành riêng cho camera, giữ góc nhìn ở phía trong cửa và tường. */}
      {[-0.1, w + 0.1].map((x) => (
        <mesh key={x} position={[x, WALL_H / 2, d / 2]} visible={false} userData={BLOCK}>
          <boxGeometry args={[0.2, WALL_H, d]} />
        </mesh>
      ))}
      {[0, d].map((z) => (
        <mesh key={z} position={[w / 2, WALL_H / 2, z]} visible={false} userData={BLOCK}>
          <boxGeometry args={[w, WALL_H, 0.08]} />
        </mesh>
      ))}
      <mesh position={[w / 2, WALL_H, d / 2]} visible={false} userData={BLOCK}>
        <boxGeometry args={[w, 0.12, d]} />
      </mesh>
      <ZoneSign name="Lối ra" x={door.x} y={d - 0.18} h={3.75} size={2} />
      <group position={[counter.x, 0, counter.y - 1.3]}>
        <NpcModel code="npc_anh_phuc" />
      </group>
    </>
  );
}

/** Dải thảm mũi tên từ cửa chạy tới chân thang lên (canvas lặp chevron vàng trên nền đỏ). */
function StairsGuide({ from, to }: { from: { x: number; y: number }; to: { x: number; y: number } }) {
  const len = Math.hypot(to.x - from.x, to.y - from.y);
  const tex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const g = c.getContext("2d")!;
    g.fillStyle = "#7a1f24";
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = "#f3c75a";
    // chevron chỉ về +x của texture
    g.beginPath();
    g.moveTo(30, 18);
    g.lineTo(90, 64);
    g.lineTo(30, 110);
    g.lineTo(52, 110);
    g.lineTo(112, 64);
    g.lineTo(52, 18);
    g.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.repeat.set(Math.round(len / 1.2), 1);
    return t;
  }, [len]);
  useDispose(tex, (t) => t.dispose());
  return (
    <mesh
      position={[(from.x + to.x) / 2, 0.008, (from.y + to.y) / 2]}
      rotation={[-Math.PI / 2, 0, -Math.atan2(to.y - from.y, to.x - from.x)]}
      receiveShadow
    >
      <planeGeometry args={[len, 1]} />
      <meshStandardMaterial map={tex} roughness={0.9} />
    </mesh>
  );
}

/** `code`: mã phòng (kind game_hall) trong INTERIORS. */
export function GameHallRoom({ bridge, code, room = 1, onReady }: {
  bridge: GameBridge;
  code: string;
  room?: number;
  onReady: () => void;
}) {
  const def = INTERIORS[code] as GameHallDef;
  const { counter } = def;
  const floor = useMemo(() => (x: number, y: number) => hallFloorHeight(def, room, { x, y }), [def, room]);
  const playerPos = useRoomDoor(bridge, code, floor);
  // đi tới đầu kia của thang thì đổi tầng (một lần mỗi lần đi tới, quay lại sàn mới bắn lại được)
  const atEnd = useRef(false);
  const { up } = floorFlights(def, room);
  useFrame(() => {
    const p = { x: playerPos.x, y: playerPos.z };
    const end = hallStairDirection(def, room, p);
    if (end && !atEnd.current) bridge.emit({ type: "changeFloor", dir: end });
    atEnd.current = !!end;
  });
  const [near, setNear] = useState<number | null>(null);
  // slot → bàn chưa kết thúc ở bàn 3D đó
  const [stats, setStats] = useState(() => new Map<number, TableStat>());
  useEffect(
    () =>
      bridge.onCommand((c) => {
        if (c.type !== "hallTables") return;
        setHallSeats(def.tables, c.tables);
        setStats(new Map(c.tables.flatMap((t) => (t.spot && t.status !== "ended" ? [[t.spot.slot, t] as const] : []))));
      }),
    [bridge, def.tables],
  );
  // ra khỏi phòng thì không ai còn ngồi
  useEffect(() => () => setHallSeats([], []), []);
  const nearRef = useRef<number | null>(null);
  useFrame(() => {
    let best: number | null = null;
    let bestD = Infinity;
    def.tables.forEach((t, i) => {
      const dist = Math.hypot(t.x - playerPos.x, t.y - playerPos.z);
      if (dist < NEAR[t.kind] && dist < bestD) [best, bestD] = [i, dist];
    });
    if (best !== nearRef.current) setNear((nearRef.current = best));
  });
  const hallInteraction = () => {
    const slot = nearRef.current;
    const t = slot !== null ? def.tables[slot] : undefined;
    const at = t ?? counter;
    const distance = Math.hypot(at.x - playerPos.x, at.y - playerPos.z);
    if (distance >= (t ? NEAR[t.kind] : 3)) return null;
    return {
      id: `hall:${code}:${slot ?? "counter"}`, kind: CONTEXT_ACTION.PLAY, distance,
      activate: () => bridge.emit({ type: "openCityPoi", code: def.poi, game: t?.game, slot: slot ?? undefined }),
    };
  };
  useKeyE(() => hallInteraction()?.activate());
  useContextInteraction(bridge, hallInteraction);

  return (
    <group>
      <hemisphereLight args={["#fff6e8", "#a58872", 1.65]} />
      <directionalLight position={[14, 6.5, 23]} color="#fff2df" intensity={0.85} />
      <pointLight position={[def.w / 2, 4.5, 5.5]} color="#ffdeb2" intensity={65} distance={13} />
      <pointLight position={[def.w - 1, 5.8, 10.8]} color="#ffe8c9" intensity={28} distance={10} />
      <Suspense fallback={null}>
        <HallArchitecture room={room} def={def} onReady={onReady} />
      </Suspense>
      <Suspense fallback={null}>
        {def.tables.map((t, i) => (
          <Table key={i} t={t} near={near === i} stat={stats.get(i)} />
        ))}
        {/* dây nhung chắn trước Sảnh Tỷ Phú, chừa lối thảm đỏ ở giữa */}
        {[14.6, 16.2, 22.2, 23.8].map((x) => (
          <Model key={x} name="velvet-rope" position={[x, 0, 10.6]} rotation-y={Math.PI / 2} />
        ))}
        {[
          [2, 28.5],
          [16, 28.5],
          [2, 10.5],
          [38, 10.5],
        ].map(([x, y]) => (
          <Model key={`${x}:${y}`} name="urn-palm" position={[x!, 0, y!]} />
        ))}
      </Suspense>
      {up && room === 1 && <StairsGuide from={{ x: def.door.x + 1.8, y: flightPoint(up, 0).y + 0.9 }} to={{ x: up.c0 - 0.3, y: flightPoint(up, 0).y + 0.9 }} />}
      <RemotePlayers bridge={bridge} />
    </group>
  );
}
