import { expect, it, vi } from "vitest";
import * as THREE from "three/webgpu";
import { prepareEnvironment } from "../src/prepare-environment";

const audit = vi.hoisted(() => ({ dispose: vi.fn(), targetDispose: vi.fn() }));
vi.mock("three/webgpu", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three/webgpu")>();
  return {
    ...actual,
    PMREMGenerator: class {
      constructor(private renderer: THREE.WebGPURenderer) {}
      fromEquirectangular(
        _source: THREE.Texture,
        existing?: THREE.RenderTarget,
      ) {
        const output = existing ?? new actual.RenderTarget(4, 4);
        if (!existing) output.addEventListener("dispose", audit.targetDispose);
        const previous = this.renderer.getRenderTarget();
        this.renderer.setRenderTarget(output);
        const mesh = new actual.Mesh();
        const camera = new actual.OrthographicCamera();
        this.renderer.render(mesh, camera);
        this.renderer.render(mesh, camera);
        this.renderer.setRenderTarget(previous);
        return output;
      }
      dispose() {
        audit.dispose();
      }
    },
  };
});

it("links the actual filter draw contexts before rendering and reuses one environment", async () => {
  const finishes: (() => void)[] = [];
  let activeTarget: THREE.RenderTarget | null = null;
  const renderer = {
    init: vi.fn(async () => {}),
    getRenderTarget() {
      return activeTarget;
    },
    setRenderTarget(target: THREE.RenderTarget | null) {
      activeTarget = target;
    },
    compileAsync: vi.fn(() => {
      expect(activeTarget).not.toBeNull();
      return new Promise<void>((resolve) => finishes.push(resolve));
    }),
    render: vi.fn(),
  };
  const source = new THREE.Texture();
  const pending = prepareEnvironment(
    renderer as unknown as THREE.WebGPURenderer,
    source,
  );
  await Promise.resolve();
  expect(renderer.compileAsync).toHaveBeenCalledTimes(1);
  expect(renderer.render).not.toHaveBeenCalled();
  expect(activeTarget).toBeNull();
  finishes.forEach((finish) => finish());
  const output = await pending;
  expect(renderer.render).toHaveBeenCalledTimes(2);
  expect(
    prepareEnvironment(renderer as unknown as THREE.WebGPURenderer, source),
  ).toBe(pending);
  expect(audit.dispose).toHaveBeenCalled();
  output.dispose();
});

it("releases failed filter resources and allows a later attempt", async () => {
  const renderer = {
    init: async () => {},
    getRenderTarget: () => null,
    setRenderTarget: () => {},
    compileAsync: async () => {
      throw new Error("link failed");
    },
    render: vi.fn(),
  } as unknown as THREE.WebGPURenderer;
  const source = new THREE.Texture();
  const pending = prepareEnvironment(renderer, source);
  await expect(pending).rejects.toThrow("link failed");
  expect(audit.targetDispose).toHaveBeenCalled();
  expect(renderer.render).not.toHaveBeenCalled();
  const retry = prepareEnvironment(renderer, source);
  expect(retry).not.toBe(pending);
  await expect(retry).rejects.toThrow("link failed");
});
