import { useEffect, useMemo } from "react";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CanvasTexture, PlaneGeometry, SRGBColorSpace } from "three/webgpu";

export interface DrivingGroundSign {
  title: string;
  label: string;
  at: [number, number, number];
  yaw: number;
  width?: number;
  height?: number;
  ground?: boolean;
  groundColor?: string;
}

interface DrivingGroundSignsProps {
  signs: readonly DrivingGroundSign[];
}

export function DrivingGroundSigns({ signs }: DrivingGroundSignsProps) {
  const batch = useMemo(() => {
    if (!signs.length) return;
    const canvas = document.createElement("canvas");
    const tileWidth = 512;
    const tileHeight = 144;
    canvas.width = 1024;
    canvas.height = Math.ceil(signs.length / 2) * tileHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const planes = signs.flatMap(
      (
        {
          title,
          label,
          at,
          yaw,
          width = 3.3,
          height = label ? 0.93 : 0.66,
          ground = false,
          groundColor,
        },
        index,
      ) => {
        const x = (index % 2) * tileWidth;
        const y = Math.floor(index / 2) * tileHeight;
        if (!ground) {
          ctx.fillStyle = label ? "#134b59" : "#7f211e";
          ctx.fillRect(x, y, tileWidth, tileHeight);
          ctx.strokeStyle = "#f1dfb6";
          ctx.lineWidth = 4;
          ctx.strokeRect(x + 8, y + 8, tileWidth - 16, tileHeight - 16);
        }
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#f5ce75";
        ctx.font = "bold 28px Arial";
        if (label) ctx.fillText(label, x + 256, y + 46);
        ctx.fillStyle = groundColor ?? "#fff6d6";
        ctx.font = ground ? "bold 91px Arial" : "bold 38px Arial";
        ctx.fillText(title, x + 256, y + (label ? 91 : 74), 467);

        const geometry = new PlaneGeometry(width, height);
        const uv = geometry.attributes.uv!;
        for (let i = 0; i < uv.count; i++) {
          uv.setXY(
            i,
            (x + 1 + uv.getX(i) * (tileWidth - 2)) / canvas.width,
            1 - (y + 1 + (1 - uv.getY(i)) * (tileHeight - 2)) / canvas.height,
          );
        }
        if (ground)
          return [
            geometry
              .rotateX(-Math.PI / 2)
              .rotateY(yaw)
              .translate(...at),
          ];
        if (!label) return [geometry.rotateY(yaw).translate(...at)];
        const back = geometry
          .clone()
          .rotateY(yaw + Math.PI)
          .translate(
            at[0] - Math.sin(yaw) * 0.024,
            at[1],
            at[2] - Math.cos(yaw) * 0.024,
          );
        return [geometry.rotateY(yaw).translate(...at), back];
      },
    );
    const geometry = mergeGeometries(planes);
    planes.forEach((plane) => plane.dispose());
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 4;
    return { geometry, texture };
  }, [signs]);
  useEffect(
    () => () => {
      batch?.geometry.dispose();
      batch?.texture.dispose();
    },
    [batch],
  );
  if (!batch) return null;
  return (
    <mesh geometry={batch.geometry}>
      <meshBasicMaterial map={batch.texture} alphaTest={0.45} />
    </mesh>
  );
}
