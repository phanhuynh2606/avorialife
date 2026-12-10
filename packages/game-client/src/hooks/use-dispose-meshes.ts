import { useLayoutEffect, useMemo } from "react";
import type { Mesh } from "three/webgpu";
import { useDispose } from "./use-dispose";
import { disposeModelObjects } from "../dispose-model-objects";

/** Shared geometry survives unmount; per-instance GPU buffers must be released. */
export function useDisposeMeshes(readMeshes: () => readonly (Mesh | null)[]) {
  const owned = useMemo(() => new Set<Mesh>(), []);
  useLayoutEffect(() => {
    for (const mesh of readMeshes()) if (mesh) owned.add(mesh);
  });
  useDispose(owned, (meshes) => meshes.forEach(disposeModelObjects));
}
