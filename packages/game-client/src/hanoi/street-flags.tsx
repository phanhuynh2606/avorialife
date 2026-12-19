import { createContext, useContext, useMemo } from "react";
import { HANOI_MAP, type HanoiMap } from "@avoria/game-config";
import * as THREE from "three/webgpu";
import { useDispose } from "../hooks/use-dispose";
import { CHUNK, ChunkedMesh } from "./ChunkedMesh";
import type { AlleySignPositions } from "./alley-signs";
import { restoreGeometry, type GeometryData } from "../geometry-transfer";
import { buildFlagGeometry, planFlags } from "./street-flag-geometry";

export const HanoiFlagMapContext = createContext<HanoiMap & {
  alleySignPositions?: AlleySignPositions;
  compactOverview?: boolean;
}>(HANOI_MAP);

interface HanoiFlagsProps {
  prepared?: GeometryData;
  night?: boolean;
  lowDetail?: boolean;
}

export function HanoiFlags({
  night = false,
  lowDetail = false,
  prepared,
}: HanoiFlagsProps) {
  const map = useContext(HanoiFlagMapContext);
  const geometry = useMemo(
    () => lowDetail && prepared ? restoreGeometry(prepared) : buildFlagGeometry(planFlags(map), lowDetail),
    [prepared, map, lowDetail],
  );
  const atlas = useMemo(makeFlagAtlas, []);
  useDispose(geometry, (value) => value?.dispose());
  useDispose(atlas, (value) => value.dispose());
  if (!geometry) return null;

  return (
    <ChunkedMesh name="flags" geometry={geometry} maxDistance={CHUNK.streetDetailDistance} cell={32}>
      <meshStandardMaterial
        vertexColors
        map={atlas}
        color={night ? "#e3e3ed" : "#ffffff"}
        roughness={0.95}
        side={THREE.DoubleSide}
      />
    </ChunkedMesh>
  );
}

function makeFlagAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = "#da251d";
  ctx.fillRect(0, 0, 384, 128);
  ctx.fillStyle = "#ffcd00";
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const radius = i % 2 ? 18.3 : 44;
    ctx.lineTo(96 + Math.cos(angle) * radius, 64 + Math.sin(angle) * radius);
  }
  ctx.closePath();
  ctx.fill();
  ctx.save();
  ctx.translate(288, 64);
  // Búa ở góc trái trên, lưỡi liềm quay lên và cán cắt chéo dưới tâm cờ.
  ctx.fill(
    new Path2D(
      "M -21 -37 C 24 -44 55 -9 40 20 C 28 45 -7 44 -24 21 L -39 36 L -47 27 L -24 7 C -10 27 14 33 26 13 C 40 -7 19 -34 -21 -37 Z",
    ),
  );
  ctx.fill(
    new Path2D(
      "M -44 -16 L -24 -35 L -10 -35 L -25 -20 L 34 28 L 25 37 L -31 -14 L -37 -8 Z",
    ),
  );
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
