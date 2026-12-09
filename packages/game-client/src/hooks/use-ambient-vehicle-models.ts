import { useEffect, useState } from "react";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import * as THREE from "three/webgpu";
import { isAmbientModelMesh } from "../hanoi/ambient-vehicles";

/** Load outside Suspense so the city and its temporary traffic keep rendering. */
export function useAmbientVehicleModels(urls: readonly string[]) {
  const [models, setModels] = useState<(THREE.Group | undefined)[]>([]);
  useEffect(() => {
    let cancelled = false;
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const loaded: THREE.Group[] = [];
    function dispose() {
      const textures = new Set<THREE.Texture>();
      for (const scene of loaded)
        scene.traverse((object) => {
          if (!isAmbientModelMesh(object)) return;
          object.geometry.dispose();
          if (object.material.map) textures.add(object.material.map);
          object.material.dispose();
        });
      textures.forEach((texture) => texture.dispose());
    }
    void Promise.all(
      urls.map(async (url) => {
        try {
          const { scene } = await loader.loadAsync(url);
          scene.name = url.split("/").at(-1) ?? "vehicle";
          loaded.push(scene);
          return scene;
        } catch (error) {
          console.warn(`NPC vehicle fallback: ${url}`, error);
          return undefined;
        }
      }),
    ).then((scenes) => {
      if (cancelled) dispose();
      else setModels(scenes);
    });
    return () => {
      cancelled = true;
      dispose();
    };
  }, [urls]);
  return models;
}
