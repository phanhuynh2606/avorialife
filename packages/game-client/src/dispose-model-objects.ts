import type { Object3D } from "three/webgpu";

/** Release renderer records for a clone while retaining shared GLTF assets. */
export function disposeModelObjects(model: Object3D) {
  model.traverse((object) => {
    // Object3D.dispose is present in r186; the bundled typings still omit it.
    (object as Object3D & { dispose?: () => void }).dispose?.();
  });
}
