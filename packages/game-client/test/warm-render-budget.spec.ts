import { expect, it, vi } from "vitest";
import * as THREE from "three/webgpu";
import { budgetWarmRenders, waitForWarmGpu } from "../src/warm-render-budget";

it.each(["finish", "cancel"])(
  "restores instance pools and shadow callbacks on %s",
  (mode) => {
    const scene = new THREE.Scene();
    const pool = new THREE.InstancedMesh(undefined, undefined, 1);
    pool.castShadow = true;
    pool.visible = false;
    const hidden = new THREE.InstancedMesh(undefined, undefined, 1);
    hidden.visible = false;
    scene.add(pool, hidden);
    const before = (scene.onBeforeRender = vi.fn());
    const after = (scene.onAfterRender = vi.fn());
    const budget = budgetWarmRenders(
      { renderObject: vi.fn(), getRenderTarget: () => null },
      8,
      scene,
    );
    budget.begin();
    Reflect.apply(scene.onBeforeRender, scene, []);
    expect(pool.visible).toBe(false);
    const sun = new THREE.DirectionalLight();
    scene.overrideMaterial = new THREE.ShadowNode(
      sun,
      sun.shadow,
    ).getShadowMaterial();
    Reflect.apply(scene.onBeforeRender, scene, []);
    expect([pool.visible, pool.frustumCulled, hidden.visible]).toEqual([
      true,
      false,
      false,
    ]);
    Reflect.apply(scene.onAfterRender, scene, []);
    expect([pool.visible, pool.frustumCulled]).toEqual([false, true]);
    Reflect.apply(scene.onBeforeRender, scene, []);
    if (mode === "finish") expect(budget.end()).toBe(true);
    else budget.dispose();
    expect([pool.visible, pool.frustumCulled]).toEqual([false, true]);
    expect(scene.onBeforeRender).toBe(before);
    expect(scene.onAfterRender).toBe(after);
    expect(before).toHaveBeenCalledTimes(3);
    expect(after).toHaveBeenCalledOnce();
    budget.dispose();
  },
);

it("waits for submitted WebGPU work before publishing readiness", async () => {
  let complete!: () => void;
  const submitted = new Promise<void>((resolve) => {
    complete = resolve;
  });
  const ready = vi.fn();
  const stopRendering = vi.fn();
  const done = waitForWarmGpu(
    {
      backend: {
        device: {
          queue: {
            onSubmittedWorkDone: () => {
              expect(stopRendering).toHaveBeenCalledOnce();
              return submitted;
            },
          },
        },
      },
    },
    stopRendering,
  ).then(ready);
  await Promise.resolve();
  expect(ready).not.toHaveBeenCalled();
  complete();
  await done;
  expect(ready).toHaveBeenCalledOnce();
  await expect(
    waitForWarmGpu({ backend: {} }, stopRendering),
  ).resolves.toBeUndefined();
});

it("splits first draws across frames, includes shadow passes, and restores rendering", () => {
  let now = 0;
  const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
  const drawn: THREE.Object3D[] = [];
  const renderObject: THREE.WebGPURenderer["renderObject"] = (object) => {
    drawn.push(object);
    now += 10;
  };
  const renderer = { renderObject, getRenderTarget: () => null };
  const budget = budgetWarmRenders(renderer, 8);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const mesh = new THREE.Mesh();
  const second = new THREE.Mesh();
  const draw = (object: THREE.Object3D, pass?: string) =>
    renderer.renderObject(
      object,
      scene,
      camera,
      mesh.geometry,
      mesh.material,
      null,
      null as never,
      null as never,
      pass,
    );
  budget.begin();
  draw(mesh);
  draw(second, "shadow");
  expect(budget.end()).toBe(false);
  expect(budget.progress()).toBe(0.5);
  expect(drawn).toEqual([mesh]);
  budget.begin();
  draw(mesh);
  draw(second, "shadow");
  expect(budget.end()).toBe(true);
  expect(budget.progress()).toBe(1);
  expect(drawn).toEqual([mesh, mesh, second]);
  budget.dispose();
  expect(renderer.renderObject).toBe(renderObject);
  clock.mockRestore();
});

it("budgets an actual shader cache miss even for a previously drawn family", () => {
  const debug: Pick<THREE.WebGPURenderer["debug"], "onNodeBuilderCreated"> = {
    onNodeBuilderCreated: vi.fn(),
  };
  const previous = debug.onNodeBuilderCreated;
  let rebuild = false;
  const renderObject: THREE.WebGPURenderer["renderObject"] = () => {
    if (rebuild) debug.onNodeBuilderCreated?.(null as never, null as never);
  };
  const renderer = { renderObject, debug, getRenderTarget: () => null };
  const budget = budgetWarmRenders(renderer);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const mesh = new THREE.Mesh();
  const draw = (pass?: string) =>
    renderer.renderObject(
      mesh,
      scene,
      camera,
      mesh.geometry,
      mesh.material,
      null,
      null as never,
      null as never,
      pass,
    );
  budget.begin();
  draw();
  expect(budget.end()).toBe(true);
  rebuild = true;
  budget.begin();
  draw();
  draw("shadow");
  expect(budget.end()).toBe(false);
  budget.dispose();
  expect(debug.onNodeBuilderCreated).toBe(previous);
});

it("does not hang forever at 98% when GPU fence never resolves", async () => {
  vi.useFakeTimers();
  try {
    const stop = vi.fn();
    const pending = waitForWarmGpu(
      { backend: { device: { queue: { onSubmittedWorkDone: () => new Promise<void>(() => {}) } } } },
      stop,
      250,
    );
    expect(stop).toHaveBeenCalledOnce();
    let done = false;
    void pending.then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(249);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(done).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});
