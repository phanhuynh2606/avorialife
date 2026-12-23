import { useMemo } from "react";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { createGameBridge, DecorLayer, lightAt, Yard } from "@avoria/game-client";
import { DECOR_CONFIG, decorPlaceError, decorRect, type DecorRect } from "@avoria/game-config";

function previewItems(yard: boolean, only?: string) {
  const codes = Object.keys(DECOR_CONFIG.items).filter((code) => !only || only.split(",").includes(code));
  const middleRow = (Math.ceil(codes.length / 6) - 1) / 2;
  const taken: DecorRect[] = [];
  return Array.from({ length: yard && !only ? DECOR_CONFIG.maxPlaced : codes.length }, (_, index) => {
    const itemCode = codes[index % codes.length]!;
    const item = DECOR_CONFIG.items[itemCode]!;
    const entry = { id: String(index), itemCode, rot: 0 };
    if (!yard) {
      return { ...entry, x: (index % 6 - 2.5) * 3.2 - item.w / 2, z: (Math.floor(index / 6) - middleRow) * 3.2 - item.d / 2 };
    }
    for (const [left, top, right, bottom] of DECOR_CONFIG.zones) {
      for (let z = top; z < bottom; z++) {
        for (let x = left; x < right; x++) {
          const rect = decorRect(item, x, z, 0);
          if (decorPlaceError(rect, taken)) continue;
          taken.push(rect);
          return { ...entry, x, z };
        }
      }
    }
    throw new Error("Vườn thử không đủ chỗ đặt đồ");
  });
}

export function DecorLab({ query }: { query: URLSearchParams }) {
  const yard = query.has("yard");
  const only = query.get("only") ?? undefined;
  const low = query.has("low");
  const light = lightAt(query.has("night") ? 21 : 10);
  const bridge = useMemo(() => {
    const scene = createGameBridge();
    scene.send({ type: "setDecor", items: previewItems(yard, only), edit: null });
    return scene;
  }, [yard, only]);

  return (
    <main style={{ height: "100dvh" }}>
      <Canvas
        dpr={1}
        shadows={!low}
        camera={{ position: only ? (yard ? [7.5, 3.2, -9] : [0, 5, 13]) : yard ? [9, 17, 9] : [0, 20, 21], fov: 42 }}
        onCreated={({ camera }) => camera.lookAt(only && yard ? 3 : 0, 0.6, only && yard ? -15 : yard ? -9 : 0)}
        gl={async (props) => {
          const renderer = new THREE.WebGPURenderer({ ...(props as object), antialias: true, forceWebGL: query.has("gl") });
          await renderer.init();
          return renderer;
        }}
      >
        <color attach="background" args={[light.fog]} />
        <hemisphereLight args={[light.hemiSky, "#6f7f52", light.hemi]} />
        <directionalLight position={light.sun} intensity={light.intensity} color={light.color}
          castShadow={!low} shadow-mapSize={[1024, 1024]}
          shadow-camera-left={-24} shadow-camera-right={24} shadow-camera-top={24} shadow-camera-bottom={-24}
          shadow-bias={-0.0005} />
        {yard ? <Yard houseLevel={2} quality={low ? "Thấp" : "Trung"} /> : (
          <mesh rotation-x={-Math.PI / 2} receiveShadow>
            <planeGeometry args={[100, 100]} />
            <meshStandardMaterial color="#96b760" />
          </mesh>
        )}
        <DecorLayer bridge={bridge} animate={!low} castShadow={!low} night={light.night} />
      </Canvas>
    </main>
  );
}
