import * as THREE from "three/webgpu";
import { expect, it, vi } from "vitest";
import {
  hasPendingSceneCompiles,
  precompile,
  registerScenePass,
  waitForSceneCompiles,
} from "../src/hooks/use-precompiled";

it("warms the scene pass and restores renderer state before the next frame", async () => {
  const scene = new THREE.Scene();
  const target = new THREE.RenderTarget();
  let activeTarget: THREE.RenderTarget | null = null;
  const renderer = {
    toneMapping: THREE.ACESFilmicToneMapping,
    outputColorSpace: THREE.SRGBColorSpace,
    getRenderTarget: () => activeTarget,
    setRenderTarget: (value: THREE.RenderTarget | null) => {
      activeTarget = value;
    },
    compileAsync: vi.fn(async () => {
      expect(activeTarget).toBe(target);
      expect(renderer.toneMapping).toBe(THREE.NoToneMapping);
      expect(renderer.outputColorSpace).toBe(
        THREE.ColorManagement.workingColorSpace,
      );
    }),
  };
  const unregister = registerScenePass(renderer, target);
  const pending = precompile(
    renderer,
    scene,
    new THREE.PerspectiveCamera(),
    scene,
  );
  expect(activeTarget).toBeNull();
  expect(renderer.toneMapping).toBe(THREE.ACESFilmicToneMapping);
  expect(renderer.outputColorSpace).toBe(THREE.SRGBColorSpace);
  expect(await pending).toBe(true);
  unregister();
  renderer.compileAsync.mockImplementationOnce(async () => {
    expect(activeTarget).toBeNull();
  });
  expect(
    await precompile(renderer, scene, new THREE.PerspectiveCamera(), scene),
  ).toBe(true);
  target.dispose();
});

it("keeps hidden lights excluded while compiling hidden meshes", async () => {
  const scene = new THREE.Scene();
  const hidden = new THREE.Group();
  hidden.visible = false;
  const light = new THREE.PointLight();
  const mesh = new THREE.Mesh();
  hidden.add(light, mesh);
  scene.add(hidden);
  const compiler = {
    info: { calls: 4 },
    compileAsync: vi.fn(async () => {
      expect(compiler.info.calls).toBe(5);
      expect(hidden.visible).toBe(true);
      expect(mesh.visible).toBe(true);
      expect(light.visible).toBe(false);
    }),
  };
  expect(
    await precompile(compiler, scene, new THREE.PerspectiveCamera(), scene),
  ).toBe(true);
  expect(hidden.visible).toBe(false);
  expect(light.visible).toBe(true);
});

it("prepares each material's uniforms and each instance's buffers", async () => {
  const scene = new THREE.Scene();
  const geometry = new THREE.BoxGeometry();
  const first = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ color: "red", roughness: 0.5 }),
  );
  const second = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ color: "blue", roughness: 0.9 }),
  );
  const transparent = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ transparent: true }),
  );
  const one = new THREE.InstancedMesh(geometry, first.material, 2);
  const two = new THREE.InstancedMesh(geometry, first.material, 2);
  scene.add(first, second, transparent, one, two);
  expect(
    await precompile(
      {
        compileAsync: async () => {
          expect(first.visible).toBe(true);
          expect(second.visible).toBe(true);
          expect(transparent.visible).toBe(true);
          expect(one.visible && two.visible).toBe(true);
        },
      },
      scene,
      new THREE.PerspectiveCamera(),
      scene,
    ),
  ).toBe(true);
  expect(second.visible).toBe(true);
});

it("keeps the renderer pending until concurrent compilation succeeds or fails", async () => {
  let finish: () => void = () => {};
  let fail: (error: Error) => void = () => {};
  const one = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const two = new Promise<void>((_, reject) => {
    fail = reject;
  });
  const renderer = {
    compileAsync: vi.fn().mockReturnValueOnce(one).mockReturnValueOnce(two),
  };
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const first = precompile(renderer, scene, camera);
  const second = precompile(renderer, scene, camera);
  const retired = vi.fn();
  const disposal = waitForSceneCompiles(renderer).then(retired);
  expect(hasPendingSceneCompiles(renderer)).toBe(true);
  expect(retired).not.toHaveBeenCalled();
  finish();
  expect(await first).toBe(true);
  expect(hasPendingSceneCompiles(renderer)).toBe(true);
  fail(new Error("pipeline failed"));
  expect(await second).toBe(false);
  expect(hasPendingSceneCompiles(renderer)).toBe(false);
  await disposal;
  expect(retired).toHaveBeenCalledOnce();
});
