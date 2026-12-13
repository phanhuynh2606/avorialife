import { useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { FISHING_MODELS, type FishingView } from "../bridge";

interface CaughtFishProps {
  fish: NonNullable<FishingView["caught"]>;
}

function dispose(scene: THREE.Group) {
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    if (node instanceof THREE.SkinnedMesh) node.skeleton.dispose();
    node.geometry.dispose();
    for (const material of Array.isArray(node.material)
      ? node.material
      : [node.material]) {
      material.map?.dispose();
      material.dispose();
    }
  });
}

export function CaughtFish({ fish }: CaughtFishProps) {
  const [scene, setScene] = useState<THREE.Group | null>(null);
  const tail = useRef<THREE.Object3D | null>(null);
  const glints = useRef<THREE.Group>(null);
  useEffect(() => {
    let cancelled = false;
    let loaded: THREE.Group | undefined;
    void new GLTFLoader()
      .loadAsync(`${FISHING_MODELS}/${encodeURIComponent(fish.code)}.glb`)
      .then(({ scene }) => {
        if (cancelled) {
          dispose(scene);
          return;
        }
        loaded = scene;
        tail.current = scene.getObjectByName("Tail") ?? null;
        setScene(scene);
      })
      .catch(() => {
        /* Keep the local silhouette and the HUD portrait if loading fails. */
      });
    return () => {
      cancelled = true;
      tail.current = null;
      if (loaded) dispose(loaded);
    };
  }, [fish.code]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (tail.current) tail.current.rotation.z = Math.sin(t * 9) * 0.27;
    glints.current?.children.forEach((star, i) => {
      const size = 0.027 * Math.max(0, Math.sin(t * 3 + i * 2.4));
      star.scale.set(size * 0.55, size, size * 0.55);
      star.rotation.y = t * 2;
    });
  });
  return (
    <>
      {scene ? (
        <primitive object={scene} />
      ) : (
        <group>
          <mesh scale={[0.36, 0.1, 0.075]}>
            <sphereGeometry />
            <meshStandardMaterial color="#91adad" />
          </mesh>
          <mesh position-x={-0.39} rotation-z={-Math.PI / 2} scale-z={0.2}>
            <coneGeometry args={[0.12, 0.2, 5]} />
            <meshStandardMaterial color="#809694" />
          </mesh>
        </group>
      )}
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
