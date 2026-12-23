import { Component, Suspense, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { useGLTF } from "@react-three/drei";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { useDispose } from "../hooks/use-dispose";
import { FISHING_MODELS, type FishingView } from "../bridge";

interface CaughtFishProps {
  fish: NonNullable<FishingView["caught"]>;
}

// A missing model must not unmount the city. The result card still shows the portrait.
export class CaughtFish extends Component<CaughtFishProps> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed) return null;
    return (
      <Suspense fallback={null}>
        <FishModel fish={this.props.fish} />
      </Suspense>
    );
  }
}

function FishModel({ fish }: CaughtFishProps) {
  const { scene } = useGLTF(
    `${FISHING_MODELS}/${encodeURIComponent(fish.code)}.glb?v=photo-20261223`,
  );
  const glints = useRef<THREE.Group>(null);
  const model = useMemo(() => {
    const root = clone(scene);
    root.traverse((node) => {
      if (
        !(node instanceof THREE.Mesh) ||
        !(node.material instanceof THREE.MeshStandardMaterial)
      )
        return;
      const material = node.material.clone();
      material.emissiveMap = material.map;
      material.emissive.setScalar(0.32);
      node.material = material;
    });
    return { root, tail: root.getObjectByName("Tail") };
  }, [scene]);
  useDispose(model, ({ root }) => {
    root.traverse((node) => {
      if (node instanceof THREE.SkinnedMesh) node.skeleton.dispose();
      if (
        node instanceof THREE.Mesh &&
        node.material instanceof THREE.MeshStandardMaterial
      )
        node.material.dispose();
    });
  });
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (model.tail) model.tail.rotation.z = Math.sin(t * 9) * 0.27;
    glints.current?.children.forEach((star, i) => {
      const size = 0.027 * Math.max(0, Math.sin(t * 3 + i * 2.4));
      star.scale.set(size * 0.55, size, size * 0.55);
      star.rotation.y = t * 2;
    });
  });
  return (
    <>
      <primitive object={model.root} dispose={null} />
      {fish.rare && (
        <group ref={glints}>
          {Array.from({ length: 9 }, (_, i) => (
            <mesh
              key={i}
              position={[
                0.5 * Math.cos(i * 0.7),
                0.24 * Math.sin(i * 0.7),
                0.12,
              ]}
            >
              <octahedronGeometry />
              <meshBasicMaterial color="#ffe48d" toneMapped={false} />
            </mesh>
          ))}
        </group>
      )}
    </>
  );
}
