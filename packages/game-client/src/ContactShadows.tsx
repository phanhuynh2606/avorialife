import { useFrame } from "@react-three/fiber";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";
import * as THREE from "three/webgpu";
import type { VehicleKind } from "@avoria/game-config";

import { useDispose } from "./hooks/use-dispose";
import { usePlayerPos } from "./hooks/use-player-pos";

// shortcut: tối đa 128 bóng, tăng khi mật độ nhân vật và xe trong vùng gần vượt ngưỡng.
const MAX_SHADOWS = 128;
const RANGE_SQUARED = 36 ** 2;
const TEXTURE_SIZE = 64;

interface ShadowSource {
  root: RefObject<THREE.Object3D | null>;
  width: number;
  length: number;
  ground?: RefObject<number>;
}

const Sources = createContext<Set<ShadowSource> | null>(null);

export function useContactShadow(
  root: ShadowSource["root"],
  vehicle?: VehicleKind,
  ground?: RefObject<number>,
) {
  const sources = useContext(Sources);
  useLayoutEffect(() => {
    if (!sources) return;
    const source = {
      root,
      ground,
      width: vehicle === "car" ? 2.7 : vehicle ? 1.1 : 0.65,
      length: vehicle === "car" ? 5 : vehicle ? 2.5 : 0.55,
    };
    sources.add(source);
    return () => {
      sources.delete(source);
    };
  }, [sources, root, vehicle, ground]);
}

export function ContactShadows({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) {
  const sources = useMemo(() => new Set<ShadowSource>(), []);
  return (
    <Sources.Provider value={enabled ? sources : null}>
      {children}
      {enabled && <ShadowMesh sources={sources} />}
    </Sources.Provider>
  );
}

function ShadowMesh({ sources }: { sources: Set<ShadowSource> }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const player = usePlayerPos();
  const quad = useMemo(() => new THREE.Object3D(), []);
  const direction = useMemo(() => new THREE.Vector3(), []);
  const texture = useMemo(() => {
    const pixels = new Uint8Array(TEXTURE_SIZE ** 2 * 4);
    for (let y = 0; y < TEXTURE_SIZE; y++) {
      for (let x = 0; x < TEXTURE_SIZE; x++) {
        const radius =
          Math.hypot(x + 0.5 - TEXTURE_SIZE / 2, y + 0.5 - TEXTURE_SIZE / 2) /
          (TEXTURE_SIZE / 2);
        pixels[(y * TEXTURE_SIZE + x) * 4 + 3] = Math.round(
          105 * Math.max(0, 1 - radius ** 2) ** 2,
        );
      }
    }
    const image = new THREE.DataTexture(pixels, TEXTURE_SIZE, TEXTURE_SIZE);
    image.minFilter = image.magFilter = THREE.LinearFilter;
    image.needsUpdate = true;
    return image;
  }, []);
  useDispose(texture, (image) => image.dispose());

  useFrame(() => {
    const batch = mesh.current;
    if (!batch) return;
    let count = 0;
    for (const { root, width, length, ground } of sources) {
      const source = root.current;
      if (!source?.visible) continue;
      source.getWorldPosition(quad.position);
      if (
        (quad.position.x - player.x) ** 2 + (quad.position.z - player.z) ** 2 >
        RANGE_SQUARED
      )
        continue;
      source.getWorldDirection(direction);
      quad.position.y = (ground?.current ?? quad.position.y) + 0.004;
      quad.rotation.set(
        -Math.PI / 2,
        Math.atan2(direction.x, direction.z),
        0,
        "YXZ",
      );
      quad.scale.set(width, length, 1);
      quad.updateMatrix();
      batch.setMatrixAt(count++, quad.matrix);
      if (count === MAX_SHADOWS) break;
    }
    batch.count = count;
    if (count > 0) batch.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, MAX_SHADOWS]}
      count={0}
      frustumCulled={false}
      name="contact-shadows"
    >
      <planeGeometry />
      <meshBasicMaterial
        map={texture}
        transparent
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-1}
      />
    </instancedMesh>
  );
}
