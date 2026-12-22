// Luồng sáng chuyển cảnh: vòng sáng mặt đất + hào quang chân cổng nhẹ + bảng gỗ viền vàng "Ra Phố" / "Về Vườn".
// Bước vào vòng thì phát sự kiện 1 lần; phải bước ra xa hẳn (ARM_R) mới kích hoạt lại.
import { useDispose } from "./hooks/use-dispose";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import type { GameBridge, GameEvent } from "./bridge";
import { usePlayerPos } from "./hooks/use-player-pos";
import { isNearPoi, poiDoorAreas } from "@avoria/game-config";

const R = 1.15, // bán kính vòng kích hoạt (m): lọt gọn giữa 2 đế trụ cổng (±1,25 m)
  ARM_R = 3.5, // ra ngoài bán kính này mới bật lại
  H = 1.45; // hào quang thấp ở chân cổng để không phủ sương che cánh cổng sắt

/** Bảng gỗ viền vàng phong cách game: nổi rõ cả ban ngày lẫn nền trời đêm. */
function makeGateSign(label: string) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 112;
  const g = c.getContext("2d")!;

  g.shadowColor = "rgba(0, 0, 0, 0.55)";
  g.shadowBlur = 12;
  g.shadowOffsetY = 4;

  const wood = g.createLinearGradient(0, 10, 0, 100);
  wood.addColorStop(0, "#6b3e1b");
  wood.addColorStop(0.55, "#4c2a11");
  wood.addColorStop(1, "#331a09");
  g.fillStyle = wood;
  g.beginPath();
  g.roundRect(18, 10, 476, 88, 24);
  g.fill();

  g.shadowColor = "transparent";
  g.lineWidth = 6;
  g.strokeStyle = "#261205";
  g.stroke();

  g.lineWidth = 4;
  g.strokeStyle = "#f2c454";
  g.beginPath();
  g.roundRect(24, 16, 464, 76, 19);
  g.stroke();

  g.textAlign = "center";
  g.textBaseline = "middle";
  // Tên dài (Phòng khám Thú y, Showroom…) thu nhỏ chữ cho vừa lòng biển.
  for (let size = 44; size > 24; size -= 2) {
    g.font = `800 ${size}px 'Be Vietnam Pro', sans-serif`;
    if (g.measureText(label).width <= 436) break;
  }
  g.fillStyle = "#231004";
  g.fillText(label, 256, 58);
  g.fillStyle = "#fff7de";
  g.fillText(label, 256, 55);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }),
  );
  s.renderOrder = 10;
  s.scale.set(2.1, (2.1 * c.height) / c.width, 1);
  return s;
}

/** Hào quang chân cổng mỏng, mờ hẳn lên đỉnh để giữ rõ cánh cổng. */
function makeBeamTex() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 128, 0, 0);
  grad.addColorStop(0, "rgba(185, 242, 255, 0.42)");
  grad.addColorStop(0.45, "rgba(159, 232, 255, 0.14)");
  grad.addColorStop(1, "rgba(159, 232, 255, 0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Đĩa ánh sáng tỏa mềm dưới đất giúp nhận ra điểm bước vào ngay cả từ trên cao. */
function makeDiscTex() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(220, 250, 255, 0.48)");
  r.addColorStop(0.7, "rgba(159, 232, 255, 0.24)");
  r.addColorStop(1, "rgba(159, 232, 255, 0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function GatePortal({
  bridge,
  at,
  to,
  label,
  onEnter,
  y = 0,
}: {
  /** Độ cao mặt nền (vỉa hè ngoài phố cao hơn y = 0). */
  y?: number;
  bridge: GameBridge;
  at: [number, number];
  to?: "city" | "farm";
  /** Cửa khác (showroom…): chữ trên bảng + sự kiện phát khi bước vào. */
  label?: string;
  onEnter?: GameEvent;
}) {
  const playerPos = usePlayerPos();
  const doorCode = onEnter?.type === "openCityPoi" && poiDoorAreas(onEnter.code) ? onEnter.code : undefined;
  const text = label ?? (to === "city" ? "Ra Phố →" : "← Về Vườn");
  const plate = useMemo(() => makeGateSign(text), [text]);
  const beamTex = useMemo(makeBeamTex, []);
  const discTex = useMemo(makeDiscTex, []);
  useDispose(plate, () => {
      plate.material.map?.dispose();
      plate.material.dispose();
      beamTex.dispose();
      discTex.dispose();
    });
  // chưa kích hoạt được tới khi người chơi đứng ngoài ARM_R ít nhất 1 lần
  const armed = useRef(false);
  const ring = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (ring.current) {
      const s = 1 + 0.06 * Math.sin(t * 3);
      ring.current.scale.set(s, s, 1);
    }
    const d = Math.hypot(playerPos.x - at[0], playerPos.z - at[1]);
    if (d > ARM_R) armed.current = true;
    else if (armed.current && (doorCode ? isNearPoi({ x: playerPos.x, y: playerPos.z }, doorCode) : d < R)) {
      armed.current = false;
      // Đồng bộ vị trí về cửa sau khi rời phòng không phải bước đi vào cửa.
      if (doorCode && !playerPos.moved) return;
      bridge.emit(onEnter ?? { type: to === "city" ? "enterCity" : "returnFarm" });
    }
  });
  return (
    <group position={[at[0], y, at[1]]}>
      {!doorCode && (
        <>
          <mesh rotation-x={-Math.PI / 2} position-y={0.03} renderOrder={5}>
            <circleGeometry args={[R, 40]} />
            <meshBasicMaterial
              map={discTex}
              transparent
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              toneMapped={false}
            />
          </mesh>
          <mesh position-y={H / 2} renderOrder={6}>
            <cylinderGeometry args={[R * 0.9, R, H, 32, 1, true]} />
            <meshBasicMaterial
              map={beamTex}
              transparent
              depthWrite={false}
              side={THREE.DoubleSide}
              blending={THREE.AdditiveBlending}
              toneMapped={false}
            />
          </mesh>
          <mesh
            ref={ring}
            rotation-x={-Math.PI / 2}
            position-y={0.05}
            renderOrder={7}
          >
            <ringGeometry args={[R - 0.14, R, 48]} />
            <meshBasicMaterial
              color="#d8f7ff"
              transparent
              opacity={0.92}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        </>
      )}
      <primitive object={plate} position={[0, 3.25, 0]} />
    </group>
  );
}
