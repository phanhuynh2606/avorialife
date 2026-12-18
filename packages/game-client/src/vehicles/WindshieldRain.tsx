import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type RefObject } from "react";
import * as T from "three/webgpu";
import { useDispose } from "../hooks/use-dispose";
import type { CabinStyle } from "./DriverCabin";

const WIDTH = 768;
const FPS = 30;
const DRY_SECONDS = 4;
const FADE_INTERVAL = 0.25;
const DROPS_PER_SECOND = 250;
const SWEEP_SECONDS = 1.45;
const MAX_ANGLE = 1.85;

interface WindshieldRainProps {
  rain: boolean;
  drops: boolean;
  view: RefObject<boolean>;
  family: CabinStyle["family"];
}

function bladeAngle(phase: number) {
  return (MAX_ANGLE * (1 - Math.cos(2 * Math.PI * phase))) / 2;
}

export function advanceWiper(phase: number, dt: number, rain: boolean) {
  if (!rain && phase === 0) return 0;
  const next = phase + dt / SWEEP_SECONDS;
  return rain ? next % 1 : next >= 1 ? 0 : next;
}

function createGlass(classic: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  const height = classic ? 185 : 360;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.generateMipmaps = false;
  map.minFilter = T.LinearFilter;
  const length = height * 0.87;
  const pivots = classic ? [82, 465] : [112, 442];
  const beads = document.createElement("canvas");
  beads.width = WIDTH;
  beads.height = height;
  const water = beads.getContext("2d")!;
  let phase = 0,
    fade = 0,
    dry = DRY_SECONDS,
    elapsed = 0;

  function update(dt: number, rain: boolean, drops: boolean) {
    elapsed += dt;
    if (elapsed < 1 / FPS) return;
    const remainder = elapsed % (1 / FPS);
    dt = Math.min(elapsed - remainder, 0.1);
    elapsed = remainder;
    const previous = bladeAngle(phase);
    phase = advanceWiper(phase, dt, rain);
    const angle = bladeAngle(phase);
    ctx.clearRect(0, 0, WIDTH, height);
    if (drops) {
      // Gom bước mờ để alpha 8-bit không tích tụ thành sương sau nhiều phút.
      fade += dt;
      if (!rain || fade >= FADE_INTERVAL) {
        water.globalCompositeOperation = "destination-out";
        water.fillStyle = "white";
        water.globalAlpha = rain
          ? fade / DRY_SECONDS
          : Math.min(1, dt / (DRY_SECONDS - dry));
        water.fillRect(0, 0, WIDTH, height);
        water.globalAlpha = 1;
        fade = 0;
      }
      if (rain) {
        water.globalCompositeOperation = "source-over";
        for (let i = 0; i < DROPS_PER_SECOND * dt; i++) {
          const y = Math.random() * height;
          const inset = classic ? 10 : 65 * (1 - y / height);
          const x = inset + Math.random() * (WIDTH - 2 * inset);
          const r = 0.6 + Math.random() ** 3 * 2;
          water.fillStyle = "rgba(12,39,62,0.42)";
          water.beginPath();
          water.ellipse(x, y, r, r * 1.25, 0, 0, Math.PI * 2);
          water.fill();
          water.fillStyle = "rgba(225,247,255,0.85)";
          water.fillRect(x - r * 0.6, y + r * 0.25, r * 1.25, r * 0.7);
        }
      }
      water.globalCompositeOperation = "destination-out";
      water.fillStyle = "white";
      // Xóa cả cung giữa hai khung khi FPS thấp.
      for (const x of pivots) {
        water.beginPath();
        water.moveTo(x, height - 5);
        water.arc(
          x,
          height - 5,
          length,
          -Math.max(previous, angle) - 0.01,
          -Math.min(previous, angle) + 0.01,
        );
        water.fill();
      }
      ctx.drawImage(beads, 0, 0);
    } else water.clearRect(0, 0, WIDTH, height);

    if (rain || phase) {
      for (const x of pivots) {
        ctx.save();
        ctx.translate(x, height - 5);
        ctx.rotate(-angle);
        ctx.fillStyle = "#10151c";
        ctx.fillRect(0, -3, length, 6);
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(length * 0.18, -7, length * 0.48, 7);
        ctx.fillStyle = "#58616a";
        ctx.fillRect(length * 0.18, -7, length * 0.48, 2);
        ctx.restore();
      }
    }
    map.needsUpdate = true;
    dry = rain ? 0 : Math.min(DRY_SECONDS, dry + dt);
  }

  return { map, update, active: () => dry < DRY_SECONDS };
}

export function WindshieldRain({
  rain,
  drops,
  view,
  family,
}: WindshieldRainProps) {
  const classic = family === "classic";
  const mesh = useRef<T.Mesh>(null);
  const glass = useMemo(() => createGlass(classic), [classic]);
  useDispose(glass.map, (map) => map.dispose());
  useFrame((_, dt) => {
    if (!mesh.current) return;
    mesh.current.visible = (rain || glass.active()) && view.current;
    if (mesh.current.visible || (!rain && glass.active()))
      glass.update(dt, rain, drops);
  });
  // Hệ tọa độ của GLB cabin, gốc tại tâm vô-lăng.
  return (
    <mesh
      ref={mesh}
      position={classic ? [0.245, 0.174, -0.265] : [0.35, 0.26, -0.343]}
      rotation-x={classic ? 0.32 : 0.8}
    >
      <planeGeometry args={classic ? [0.86, 0.265] : [1.53, 0.75]} />
      <meshBasicMaterial
        transparent
        depthWrite={false}
        map={glass.map}
        toneMapped={false}
      />
    </mesh>
  );
}
