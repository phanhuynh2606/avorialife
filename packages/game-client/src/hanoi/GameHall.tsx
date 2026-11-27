// Cung Giải Trí (POI khu_tro_choi) ngoài phố: nhà 3 tầng kiểu Pháp vàng Hà Nội trên bãi cỏ Tây vườn hoa Lý Thái Tổ (khớp 3 tầng bên trong).
// Hàng hiên 5 vòm, ban công giữa, tháp biển neon "CUNG GIẢI TRÍ" và quân Tướng lớn trên đỉnh; cửa giữa là lối vào phòng trong.
import { createContext, memo, useContext, useMemo } from "react";
import * as THREE from "three/webgpu";
import { GAME_HALL_BUILDING, HANOI_SURFACE, serviceBuildingFrame } from "@avoria/game-config";
import { useDispose } from "../hooks/use-dispose";

const W = GAME_HALL_BUILDING.w;
const defaultFrame = serviceBuildingFrame(GAME_HALL_BUILDING);
export const GameHallPlacementContext = createContext({
  front: defaultFrame.front,
  yaw: defaultFrame.yaw,
  depth: Number(GAME_HALL_BUILDING.d),
});
const F1 = 4.6; // cao tầng trệt
const F2 = 4; // cao mỗi tầng lầu
const UPPER = 2; // số tầng lầu trên tầng trệt
const TOP = F1 + F2 * UPPER;
const TOWER_W = 7;
const BAYS = 5;
const BAY = W / BAYS;

const C = {
  wall: "#e5bd55",
  trim: "#f5efe0",
  base: "#8d8a82",
  shutter: "#2f6b4f",
  red: "#a3262a",
  glass: "#ffd99a",
} as const;

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Biển neon: nền đỏ thẫm viền bóng đèn vàng, chữ vàng phát sáng. */
const makeSign = () =>
  canvasTex(1024, 256, (g) => {
    g.fillStyle = "#5a0f14";
    g.fillRect(0, 0, 1024, 256);
    g.fillStyle = "#ffd66e";
    for (let x = 16; x < 1024; x += 32) for (const y of [14, 242]) g.fillRect(x - 5, y - 5, 10, 10);
    for (let y = 46; y < 230; y += 32) for (const x of [14, 1010]) g.fillRect(x - 5, y - 5, 10, 10);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.shadowColor = "#ffb020";
    g.shadowBlur = 22;
    g.fillStyle = "#ffe9a0";
    g.font = "900 120px 'Be Vietnam Pro', sans-serif";
    g.fillText("CUNG GIẢI TRÍ", 512, 112);
    g.shadowBlur = 8;
    g.font = "700 46px 'Be Vietnam Pro', sans-serif";
    g.fillText("Cờ · Bài · Tỷ Phú · Cá Ngựa", 512, 200);
  });

/** Mặt quân Tướng: đĩa gỗ, vòng đỏ, chữ 帥. */
const makePiece = () =>
  canvasTex(256, 256, (g) => {
    g.fillStyle = "#f1dcb0";
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = "#b0262a";
    g.lineWidth = 12;
    g.beginPath();
    g.arc(128, 128, 104, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = "#b0262a";
    g.font = "900 140px serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("帥", 128, 136);
  });

function Box({ s, p, c, e }: { s: [number, number, number]; p: [number, number, number]; c: string; e?: boolean }) {
  return (
    <mesh position={p} castShadow={!e} receiveShadow={!e}>
      <boxGeometry args={s} />
      {e ? <meshBasicMaterial color={c} toneMapped={false} /> : <meshStandardMaterial color={c} roughness={0.8} />}
    </mesh>
  );
}

/** Vòm cửa hàng hiên tầng trệt: kính sáng ấm (cửa giữa có thảm đỏ + bậc). */
function Bay({ x, door }: { x: number; door: boolean }) {
  return (
    <group position={[x, 0, 0.02]}>
      <Box s={[BAY - 1.4, 3, 0.05]} p={[0, 1.9, 0]} c={door ? "#ffe6b8" : C.glass} e />
      <mesh position={[0, 3.4, 0.03]}>
        <circleGeometry args={[(BAY - 1.4) / 2, 24, 0, Math.PI]} />
        <meshBasicMaterial color={door ? "#ffe6b8" : C.glass} toneMapped={false} />
      </mesh>
      {/* song cửa */}
      {[-0.5, 0, 0.5].map((u) => (
        <Box key={u} s={[0.06, 3, 0.06]} p={[u * (BAY - 1.4) * 0.66, 1.9, 0.04]} c="#3b2a1e" />
      ))}
      {door && (
        <>
          <Box s={[BAY - 0.8, 0.12, 1.4]} p={[0, 0.34, 0.75]} c="#b9b3a6" />
          <Box s={[BAY - 1.2, 0.02, 1.3]} p={[0, 0.41, 0.75]} c="#8a1f24" />
        </>
      )}
    </group>
  );
}

/** Cửa sổ lầu: khung trắng, kính sáng, 2 cánh chớp xanh mở. */
function Window({ x, y }: { x: number; y: number }) {
  return (
    <group position={[x, y, 0.02]}>
      <Box s={[1.5, 2.3, 0.08]} p={[0, 0, 0]} c={C.trim} />
      <Box s={[1.2, 2, 0.06]} p={[0, 0, 0.03]} c={C.glass} e />
      {[-1, 1].map((s) => (
        <Box key={s} s={[0.6, 2.1, 0.06]} p={[s * 1.08, 0, 0.06]} c={C.shutter} />
      ))}
      <Box s={[1.8, 0.14, 0.3]} p={[0, -1.25, 0.12]} c={C.trim} />
    </group>
  );
}

/** Lan can con tiện chạy dọc trục x. */
function Balustrade({ len, y, z }: { len: number; y: number; z: number }) {
  const n = Math.floor(len / 0.35);
  return (
    <group position={[0, y, z]}>
      <Box s={[len, 0.12, 0.3]} p={[0, 0.9, 0]} c={C.trim} />
      {Array.from({ length: n }, (_, i) => (
        <Box key={i} s={[0.12, 0.8, 0.12]} p={[-len / 2 + (i + 0.5) * (len / n), 0.45, 0]} c={C.trim} />
      ))}
    </group>
  );
}

export const GameHall = memo(function GameHall() {
  const { front, yaw, depth: D } = useContext(GameHallPlacementContext);
  const sign = useMemo(makeSign, []);
  const piece = useMemo(makePiece, []);
  useDispose(sign, (t) => t.dispose());
  useDispose(piece, (t) => t.dispose());
  const towerTop = TOP + 3.6;
  return (
    <group position={[front.x, HANOI_SURFACE.sidewalk, front.y]} rotation-y={yaw}>
      {/* nền đá + thân nhà */}
      <Box s={[W + 0.6, 0.3, D + 0.6]} p={[0, 0.15, -D / 2]} c={C.base} />
      <Box s={[W, TOP, D]} p={[0, 0.3 + TOP / 2, -D / 2]} c={C.wall} />
      {/* gờ ngăn tầng + phào mái */}
      {Array.from({ length: UPPER }, (_, k) => (
        <Box key={k} s={[W + 0.3, 0.3, D + 0.3]} p={[0, 0.3 + F1 + k * F2, -D / 2]} c={C.trim} />
      ))}
      <Box s={[W + 0.5, 0.4, D + 0.5]} p={[0, 0.3 + TOP, -D / 2]} c={C.trim} />
      {/* chân tường ốp đá */}
      <Box s={[W + 0.04, 0.6, D + 0.04]} p={[0, 0.6, -D / 2]} c={C.base} />
      {/* hàng hiên: 5 vòm, cửa vào ở giữa; trụ trắng giữa các vòm */}
      <group position={[0, 0.3, 0]}>
        {Array.from({ length: BAYS }, (_, i) => (
          <Bay key={i} x={-W / 2 + (i + 0.5) * BAY} door={i === (BAYS - 1) / 2} />
        ))}
        {Array.from({ length: BAYS + 1 }, (_, i) => (
          <Box key={i} s={[0.6, F1, 0.4]} p={[-W / 2 + i * BAY, F1 / 2, 0.15]} c={C.trim} />
        ))}
      </group>
      {/* tầng lầu: cửa sổ chớp xanh 2 bên, ban công giữa */}
      {Array.from({ length: UPPER }, (_, f) =>
        // tầng 2 chừa giữa cho ban công, tầng trên đủ cửa sổ
        (f === 0 ? [-4, -3, -1, 1, 3, 4] : [-4, -3, -2, 0, 2, 3, 4]).map((k) => (
          <Window key={`${f}:${k}`} x={k * (W / 9.2)} y={0.3 + F1 + f * F2 + F2 / 2} />
        )),
      )}
      <Box s={[TOWER_W, 0.25, 1.4]} p={[0, 0.45 + F1, 0.7]} c={C.trim} />
      <Balustrade len={TOWER_W} y={0.58 + F1} z={1.3} />
      <Box s={[TOWER_W - 2.4, 2.8, 0.05]} p={[0, 0.3 + F1 + 1.7, 0.02]} c={C.glass} e />
      {/* lan can mái hai cánh */}
      {[-1, 1].map((s) => (
        <group key={s} position={[s * (W / 4 + TOWER_W / 4), 0.5 + TOP, 0.1]}>
          <Balustrade len={W / 2 - TOWER_W / 2 - 0.2} y={0} z={0} />
        </group>
      ))}
      {/* tháp giữa: biển neon + trán tường + quân Tướng */}
      <Box s={[TOWER_W, 3.6, 3]} p={[0, 0.5 + TOP + 1.8, -1.5]} c={C.wall} />
      <Box s={[TOWER_W + 0.3, 0.3, 3.3]} p={[0, 0.5 + towerTop, -1.5]} c={C.trim} />
      <mesh position={[0, 0.5 + TOP + 1.8, 0.03]}>
        <planeGeometry args={[TOWER_W - 0.4, (TOWER_W - 0.4) / 4]} />
        <meshBasicMaterial map={sign} toneMapped={false} />
      </mesh>
      <group position={[0, 0.5 + towerTop + 1.9, -1.2]}>
        <mesh rotation-x={Math.PI / 2} castShadow>
          <cylinderGeometry args={[1.6, 1.6, 0.5, 40]} />
          <meshStandardMaterial color="#d9b981" roughness={0.6} />
        </mesh>
        <mesh position-z={0.26}>
          <circleGeometry args={[1.55, 40]} />
          <meshBasicMaterial map={piece} toneMapped={false} />
        </mesh>
      </group>
      {/* đèn lồng đỏ hai bên cửa + đèn hắt ra sân */}
      {[-1, 1].map((s) => (
        <group key={s} position={[s * (BAY / 2 + 0.2), 0.3 + F1 - 0.9, 0.7]}>
          <mesh>
            <sphereGeometry args={[0.38, 16, 12]} />
            <meshBasicMaterial color="#e0342b" toneMapped={false} />
          </mesh>
          <Box s={[0.04, 0.6, 0.04]} p={[0, 0.65, 0]} c="#3b2a1e" />
        </group>
      ))}
      <pointLight position={[0, 3.2, 2.5]} intensity={40} distance={12} color="#ffd59a" />
    </group>
  );
});
