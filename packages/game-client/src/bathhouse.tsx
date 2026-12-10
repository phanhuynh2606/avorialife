// Nhà tắm sân vườn dựng qua img2threejs (.img2threejs/nha-tam, ảnh 4 góc GPT Image): bấm vào để tắm (+Sạch sẽ, +Tâm trạng)
import { useMemo } from "react";
import { useDispose } from "./hooks/use-dispose";
import * as THREE from "three/webgpu";
import type { GameBridge } from "./bridge";
import { buildI2tGeometry } from "./hanoi/i2t-parts";
import { BATHHOUSE_PARTS } from "./bathhouse.generated";
import { useFarmHover } from "./farm/FarmLabels";

const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });

export function Bathhouse({ bridge, position }: { bridge: GameBridge; position: [number, number, number] }) {
  const geometry = useMemo(() => buildI2tGeometry(BATHHOUSE_PARTS), []);
  useDispose(geometry, (geometry) => geometry.dispose());
  const hover = useFarmHover("Nhà tắm");
  return (
    <mesh
      geometry={geometry}
      material={mat}
      position={position}
      castShadow
      receiveShadow
      onClick={(e) => {
        e.stopPropagation();
        hover.clear();
        bridge.emit({ type: "openWell", spot: "bath" });
      }}
      onPointerMove={hover.show}
      onPointerOut={hover.clear}
    />
  );
}
