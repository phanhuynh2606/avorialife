import { useMemo } from "react";
import * as THREE from "three/webgpu";

import { useDispose } from "../hooks/use-dispose";

type Position = [number, number, number];
export type PlateMount = [rear: Position, front?: Position, tilt?: number];

interface VehiclePlateProps {
  plate?: string;
  mount: PlateMount;
}

export function VehiclePlate({
  plate,
  mount: [rear, front, tilt = 0],
}: VehiclePlateProps) {
  const car = front !== undefined;
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = car ? 512 : 256;
    canvas.height = car ? 128 : 160;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#f6f5ec";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = ctx.fillStyle = "#17191d";
    ctx.lineWidth = 6;
    ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = car ? "bold 84px Arial" : "bold 68px Arial";
    if (!plate)
      ctx.fillText(
        "TẠM",
        canvas.width / 2,
        canvas.height / 2,
        canvas.width - 32,
      );
    else if (car) ctx.fillText(plate, 256, 68, 472);
    else {
      const [prefix = "", ...number] = plate.trim().split(/\s+/);
      ctx.fillText(prefix, 128, number.length ? 48 : 80, 224);
      if (number.length) ctx.fillText(number.join(" "), 128, 118, 224);
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    return map;
  }, [plate, car]);
  useDispose(texture, (map) => map.dispose());

  return (
    <>
      <mesh position={rear} rotation={[tilt, Math.PI, 0]}>
        <planeGeometry args={car ? [0.54, 0.16] : [0.27, 0.175]} />
        <meshStandardMaterial map={texture} />
      </mesh>
      {front !== undefined && (
        <mesh position={front}>
          <planeGeometry args={[0.54, 0.16]} />
          <meshStandardMaterial map={texture} />
        </mesh>
      )}
    </>
  );
}
