import { expect, it, vi } from "vitest";
import * as THREE from "three/webgpu";
import { precompile, registerScenePass } from "../src/hooks/use-precompiled";

function fixture() {
  let target: THREE.RenderTarget | null = null;
  const compiled: (THREE.RenderTarget | null)[] = [];
  const renderer = {
    toneMapping: THREE.NoToneMapping,
    outputColorSpace: THREE.SRGBColorSpace,
    getRenderTarget: () => target,
    setRenderTarget: (next: THREE.RenderTarget | null) => {
      target = next;
    },
    compileAsync: vi.fn(async () => {
      compiled.push(target);
    }),
  };
  const compile = () =>
    precompile(
      renderer,
      new THREE.Mesh(),
      new THREE.PerspectiveCamera(),
      new THREE.Scene(),
    );
  return { renderer, compiled, compile };
}

it("late models compile to the default target after a post pass unregisters and disposes", async () => {
  const { renderer, compiled, compile } = fixture();
  const target = new THREE.RenderTarget(4, 4);
  const unregister = registerScenePass(renderer, target);
  await compile();
  expect(compiled).toEqual([target]);
  unregister();
  target.dispose();
  await compile();
  expect(compiled).toEqual([target, null]);
});

it("an old pass cleanup cannot unregister its replacement", async () => {
  const { renderer, compiled, compile } = fixture();
  const first = new THREE.RenderTarget(4, 4);
  const second = new THREE.RenderTarget(4, 4);
  const unregisterFirst = registerScenePass(renderer, first);
  const unregisterSecond = registerScenePass(renderer, second);
  unregisterFirst();
  await compile();
  expect(compiled).toEqual([second]);
  unregisterSecond();
  await compile();
  expect(compiled).toEqual([second, null]);
  first.dispose();
  second.dispose();
});
