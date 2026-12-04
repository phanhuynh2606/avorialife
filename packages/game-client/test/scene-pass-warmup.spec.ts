import * as THREE from "three/webgpu";
import { expect, it, vi } from "vitest";
import { precompile, registerScenePass } from "../src/hooks/use-precompiled";

it("warms the scene pass and restores renderer state before the next frame", async () => {
  const scene = new THREE.Scene();
  const target = new THREE.RenderTarget();
  let activeTarget: THREE.RenderTarget | null = null;
  const renderer = {
    toneMapping: THREE.ACESFilmicToneMapping,
    outputColorSpace: THREE.SRGBColorSpace,
    getRenderTarget: () => activeTarget,
    setRenderTarget: (value: THREE.RenderTarget | null) => { activeTarget = value; },
    compileAsync: vi.fn(async () => {
      expect(activeTarget).toBe(target);
      expect(renderer.toneMapping).toBe(THREE.NoToneMapping);
      expect(renderer.outputColorSpace).toBe(THREE.ColorManagement.workingColorSpace);
    }),
  };
  const unregister = registerScenePass(renderer, target);
  const pending = precompile(renderer, scene, new THREE.PerspectiveCamera(), scene);
  expect(activeTarget).toBeNull();
  expect(renderer.toneMapping).toBe(THREE.ACESFilmicToneMapping);
  expect(renderer.outputColorSpace).toBe(THREE.SRGBColorSpace);
  expect(await pending).toBe(true);
  unregister();
  renderer.compileAsync.mockImplementationOnce(async () => { expect(activeTarget).toBeNull(); });
  expect(await precompile(renderer, scene, new THREE.PerspectiveCamera(), scene)).toBe(true);
  target.dispose();
});
