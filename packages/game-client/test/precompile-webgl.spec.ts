import { afterEach, expect, it, vi } from "vitest";
import {
  BoxGeometry,
  DirectionalLight,
  RenderTarget,
  ShadowNode,
  BufferGeometry,
  Group,
  InstancedMesh,
  Line,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Points,
  Scene,
  Sprite,
  type Object3D,
} from "three/webgpu";
import {
  cityWarmupQueue,
  hasPendingSceneCompiles,
  precompile,
  precompileSceneMeshes,
  scheduleBackgroundCompile,
  setCellVisible,
  waitForSceneCompiles,
} from "../src/hooks/use-precompiled";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it("queues streamed shaders at background priority and falls back without postTask", () => {
  const compile = vi.fn(async () => {});
  const postTask = vi.fn();
  vi.stubGlobal("window", { scheduler: { postTask } });
  scheduleBackgroundCompile(compile);
  expect(postTask).toHaveBeenCalledWith(compile, { priority: "background" });
  expect(compile).not.toHaveBeenCalled();
  vi.stubGlobal("window", {});
  scheduleBackgroundCompile(compile);
  expect(compile).toHaveBeenCalledOnce();
});

it("keeps a distant duplicate hidden until its idle compile finishes", async () => {
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  const layer = new Group();
  layer.userData.hanoiShadowCaster = false;
  const near = new Mesh(new BoxGeometry());
  const far = new Mesh(near.geometry, near.material);
  far.position.x = 5000;
  const caster = new Mesh(near.geometry, near.material);
  caster.castShadow = true;
  caster.visible = false;
  layer.add(near, far, caster);
  scene.add(layer);
  let idle!: IdleRequestCallback;
  vi.stubGlobal("requestIdleCallback", (fn: IdleRequestCallback) => {
    idle = fn;
    return 1;
  });
  vi.stubGlobal("cancelIdleCallback", vi.fn());
  const submitted: Object3D[] = [];
  let release!: () => void;
  const gl = {
    compileAsync: async (root: Object3D) => {
      submitted.push(...compiledMeshes(root));
      if (root === far)
        await new Promise<void>((resolve) => {
          release = resolve;
        });
    },
  };
  const queue = cityWarmupQueue(gl, scene, camera);
  await precompileSceneMeshes(gl, scene, camera, () => true, vi.fn(), {
    city: true,
    queue,
  });
  expect(submitted).toEqual([near, caster]);
  queue.start();
  setCellVisible(far, true);
  expect(far.visible).toBe(false);
  idle({ didTimeout: false, timeRemaining: () => 8 });
  expect(submitted.at(-1)).toBe(far);
  expect(far.visible).toBe(false);
  release();
  await waitForSceneCompiles(gl);
  expect(far.visible).toBe(true);
  queue.defer(far);
  setCellVisible(far, false);
  queue.dispose();
  expect(far.visible).toBe(false);
  setCellVisible(far, true);
  expect(far.visible).toBe(true);
});

function compiledMeshes(object: Object3D) {
  const meshes: Object3D[] = [];
  object.traverseVisible((node) => {
    const mesh = node as Mesh;
    if (mesh.isMesh && (!Array.isArray(mesh.material) || mesh.material.length))
      meshes.push(mesh);
  });
  return meshes;
}

it("allows cancellation between city selection batches before masking the scene", async () => {
  const scene = new Scene();
  const mesh = new Mesh(new BoxGeometry());
  scene.add(mesh);
  const compileAsync = vi.fn();
  vi.spyOn(performance, "now").mockReturnValueOnce(0).mockReturnValue(10);
  let active = true;
  const pending = precompileSceneMeshes(
    { compileAsync },
    scene,
    new PerspectiveCamera(),
    () => active,
    vi.fn(),
    { city: true },
  );
  active = false;
  await pending;
  expect(compileAsync).not.toHaveBeenCalled();
  expect(mesh.visible).toBe(true);
});

it("warms hidden and distant streets before the camera reaches them", async () => {
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  camera.position.x = 500;
  const block = new Group();
  block.position.set(500, 0, 90);
  const near = new Mesh(new BoxGeometry());
  const instances = new InstancedMesh(
    new BoxGeometry(),
    new MeshBasicMaterial(),
    1,
  );
  instances.setMatrixAt(0, near.matrix.clone().makeTranslation(0, 0, 180));
  const far = new Mesh(new BoxGeometry());
  far.position.z = 300;
  const hidden = new Mesh(new BoxGeometry());
  hidden.visible = false;
  block.add(near, far, hidden, instances);
  scene.add(block);
  const prepared: Object3D[][] = [];
  const compileAsync = vi.fn(async (object: Object3D) => {
    prepared.push(compiledMeshes(object));
  });
  await precompileSceneMeshes(
    { compileAsync },
    scene,
    camera,
    () => true,
    vi.fn(),
    { city: true },
  );
  expect(prepared).toEqual([[near, far, hidden, instances]]);
  expect(hidden.visible).toBe(false);
  expect(near.frustumCulled).toBe(true);
  expect(compiledMeshes(scene)).toEqual([near, far, instances]);

  // Vật thể trong khung vẫn cần chuẩn bị dù nằm ngoài bán kính.
  const ahead = new Mesh(new BoxGeometry());
  ahead.position.set(500, 0, -180);
  scene.add(ahead);
  await precompileSceneMeshes(
    { compileAsync },
    scene,
    camera,
    () => true,
    vi.fn(),
    { city: true },
  );
  expect(prepared[1]).toEqual([near, far, hidden, instances, ahead]);
});

it("covers every city material and warms hidden casters on the light's depth target", async () => {
  const scene = new Scene();
  const sun = new DirectionalLight();
  sun.castShadow = true;
  const depth = new RenderTarget();
  sun.shadow.map = depth;
  const group = new Group();
  group.visible = false;
  const tree = new Mesh(new BoxGeometry());
  tree.castShadow = true;
  const sign = new Mesh(new BoxGeometry());
  sign.position.x = 5000;
  group.add(tree, sign);
  scene.add(sun, group);
  const color = new RenderTarget();
  let target = color;
  const programs = new Set();
  const casters: Object3D[] = [];
  const compiler = {
    getRenderTarget: () => target,
    setRenderTarget: (next: RenderTarget | null) => {
      target = next ?? color;
    },
    compileAsync: async (root: Object3D) => {
      for (const mesh of compiledMeshes(root)) {
        if (
          target === depth &&
          scene.overrideMaterial ===
            new ShadowNode(sun, sun.shadow).getShadowMaterial()
        )
          casters.push(mesh);
        else programs.add((mesh as Mesh).material);
      }
    },
  };
  await precompileSceneMeshes(
    compiler,
    scene,
    new PerspectiveCamera(),
    () => true,
    vi.fn(),
    { city: true },
  );
  expect(programs).toEqual(new Set([tree.material, sign.material]));
  expect(casters).toEqual([tree]);
  expect(target).toBe(color);
  expect(scene.overrideMaterial).toBeNull();
  expect(group.visible).toBe(false);
  const late = new Mesh(new BoxGeometry());
  late.castShadow = true;
  late.visible = false;
  await precompile(compiler, late, new PerspectiveCamera(), scene);
  expect(casters).toContain(late);
  expect(programs.has(late.material)).toBe(true);
  expect(late.visible).toBe(false);
});

it("prepares separate buffers of late model meshes sharing the same shader", async () => {
  const group = new Group();
  group.visible = false;
  const material = new MeshBasicMaterial();
  const first = new Mesh(new BoxGeometry(), material);
  const second = new Mesh(new BoxGeometry(), material);
  group.add(first, second);
  const compileAsync = vi.fn(async (object: Object3D) => {
    expect(compiledMeshes(object)).toEqual([first, second]);
  });
  expect(
    await precompile(
      { compileAsync },
      group,
      new PerspectiveCamera(),
      new Scene(),
    ),
  ).toBe(true);
  expect(compileAsync).toHaveBeenCalledOnce();
  expect(group.visible).toBe(false);
  expect(first.visible).toBe(true);
  expect(second.visible).toBe(true);
});

it("prepares every selected mesh, including duplicate shader families, in one scene pass", async () => {
  const scene = new Scene();
  const first = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  const second = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  const duplicate = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  first.position.z = second.position.z = duplicate.position.z = -2;
  const hidden = new Mesh(new BoxGeometry());
  hidden.visible = false;
  const far = new Mesh(new BoxGeometry());
  far.position.x = 1000;
  const hiddenMaterial = hidden.material,
    farMaterial = far.material;
  scene.add(first, second, duplicate, hidden, far);
  const prepared: Object3D[][] = [];
  const compileAsync = vi.fn(async (object: Object3D) => {
    prepared.push(compiledMeshes(object));
  });
  const progress = vi.fn();
  await precompileSceneMeshes(
    { compileAsync },
    scene,
    new PerspectiveCamera(),
    () => true,
    progress,
  );
  expect(compileAsync).toHaveBeenCalledOnce();
  expect(compileAsync.mock.calls[0]![0]).toBe(scene);
  expect(prepared).toEqual([[first, second, duplicate]]);
  expect(progress).toHaveBeenLastCalledWith(1);
  expect(hidden.visible).toBe(false);
  expect(hidden.material).toBe(hiddenMaterial);
  expect(far.material).toBe(farMaterial);
});

it.each([
  { backend: { isWebGPUBackend: true }, expected: 16 },
  { backend: { isWebGLBackend: true, parallel: {} }, expected: 8 },
  { backend: { isWebGLBackend: true, parallel: null }, expected: 1 },
])(
  "warms each city object once across $expected passes and restores materials before yielding",
  async ({ backend, expected }) => {
    const scene = new Scene();
    const camera = new PerspectiveCamera();
    const meshes = Array.from({ length: 17 }, () => new Mesh(new BoxGeometry()));
    const hidden = new Mesh(new BoxGeometry());
    hidden.visible = false;
    scene.add(hidden, ...meshes);
    const materials = [...meshes, hidden].map((mesh) => mesh.material);
    const passes: Object3D[][] = [];
    const release: (() => void)[] = [];
    const progress = vi.fn();
    const pending = precompileSceneMeshes(
      {
        backend,
        compileAsync: (object, _camera, _scene, report) => {
          passes.push(compiledMeshes(object));
          return new Promise<void>((resolve) => {
            release.push(() => {
              report?.({ loaded: 1, total: 1 });
              resolve();
            });
          });
        },
      },
      scene,
      camera,
      () => true,
      progress,
      { city: true },
    );
    if (expected > 1) {
      expect(passes).toHaveLength(0);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(passes).toHaveLength(2);
      [...meshes, hidden].forEach((mesh, index) =>
        expect(mesh.material).toBe(materials[index]),
      );
      await vi.waitFor(() => expect(passes).toHaveLength(expected));
    }
    expect(passes).toHaveLength(expected);
    expect(passes.flat()).toHaveLength(meshes.length + 1);
    expect(new Set(passes.flat())).toEqual(new Set([...meshes, hidden]));
    [...meshes, hidden].forEach((mesh, index) =>
      expect(mesh.material).toBe(materials[index]),
    );
    expect(hidden.visible).toBe(false);
    for (const finish of release.reverse()) finish();
    await pending;
    expect(progress).toHaveBeenNthCalledWith(1, 1 / passes.length);
    expect(progress).toHaveBeenLastCalledWith(1);
  },
);

it("keeps the target alive until the last WebGPU pass settles after leaving the city", async () => {
  const scene = new Scene();
  scene.add(new Mesh(new BoxGeometry()), new Mesh(new BoxGeometry()));
  let finish!: () => void;
  const last = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const gl = {
    backend: { isWebGPUBackend: true },
    compileAsync: vi
      .fn()
      .mockRejectedValueOnce(new Error("failed pass"))
      .mockReturnValue(last),
  };
  let active = true;
  const progress = vi.fn();
  const pending = precompileSceneMeshes(
    gl,
    scene,
    new PerspectiveCamera(),
    () => active,
    progress,
    { city: true },
  );
  active = false;
  const dispose = vi.fn();
  const cleanup = waitForSceneCompiles(gl).then(dispose);
  await Promise.resolve();
  expect(hasPendingSceneCompiles(gl)).toBe(true);
  expect(dispose).not.toHaveBeenCalled();
  finish();
  await Promise.all([pending, cleanup]);
  expect(hasPendingSceneCompiles(gl)).toBe(false);
  expect(dispose).toHaveBeenCalledOnce();
  expect(progress).not.toHaveBeenCalled();
});

it("prepares visible sprites, lines and points alongside meshes", async () => {
  const scene = new Scene();
  const sprite = new Sprite();
  const line = new Line(new BoxGeometry());
  const points = new Points(new BoxGeometry());
  const hidden = new Sprite();
  hidden.visible = false;
  sprite.position.z = line.position.z = points.position.z = -2;
  scene.add(sprite, line, points, hidden);
  const prepared: Object3D[] = [];
  const compileAsync = vi.fn(async (object: Object3D) => {
    object.traverseVisible((node) => {
      if ("material" in node && !Array.isArray(node.material))
        prepared.push(node);
    });
  });
  await precompileSceneMeshes(
    { compileAsync },
    scene,
    new PerspectiveCamera(),
    () => true,
    () => {},
  );
  expect(prepared).toEqual([sprite, line, points]);
  expect(hidden.visible).toBe(false);
});

it("prepares hidden zero-count instance pools before walking reveals their pipelines", async () => {
  const scene = new Scene();
  const pool = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 4);
  pool.visible = false;
  pool.count = 0;
  pool.position.x = 1000;
  scene.add(pool);
  const prepared: Object3D[][] = [];
  await precompileSceneMeshes(
    {
      compileAsync: async (object) => {
        prepared.push(compiledMeshes(object));
      },
    },
    scene,
    new PerspectiveCamera(),
    () => true,
    () => {},
  );
  expect(prepared).toEqual([[pool]]);
  expect(pool.visible).toBe(false);
  expect(pool.count).toBe(0);
});

it("does not build shaders for empty placeholder pools", async () => {
  const scene = new Scene();
  scene.add(
    new InstancedMesh(new BufferGeometry(), new MeshBasicMaterial(), 0),
  );
  const compileAsync = vi.fn(async () => {});
  await precompileSceneMeshes(
    { compileAsync },
    scene,
    new PerspectiveCamera(),
    () => true,
    () => {},
  );
  expect(compileAsync).not.toHaveBeenCalled();
});

it("keeps an in-view child of an offscreen mesh without compiling its parent", async () => {
  const scene = new Scene();
  const parent = new Mesh(new BoxGeometry());
  parent.position.x = 1000;
  const child = new Mesh(new BoxGeometry());
  child.position.set(-1000, 0, -2);
  parent.add(child);
  scene.add(parent);
  const original = parent.material;
  const prepared: Object3D[][] = [];
  const compileAsync = vi.fn(async (object: Object3D) => {
    prepared.push(compiledMeshes(object));
  });
  await precompileSceneMeshes(
    { compileAsync },
    scene,
    new PerspectiveCamera(),
    () => true,
    () => {},
  );
  expect(parent.material).toBe(original);
  expect(prepared).toEqual([[child]]);
  expect(child.parent).toBe(parent);
});

it("restores the scene after a failed compile and suppresses retired progress", async () => {
  const scene = new Scene();
  const selected = new Mesh(new BoxGeometry());
  selected.position.z = -2;
  const hidden = new Mesh(new BoxGeometry());
  hidden.visible = false;
  const original = hidden.material;
  scene.add(selected, hidden);
  let active = true;
  const progress = vi.fn();
  const compileAsync = vi.fn(async () => {
    active = false;
    throw new Error("compile failed");
  });
  await precompileSceneMeshes(
    { compileAsync },
    scene,
    new PerspectiveCamera(),
    () => active,
    progress,
  );
  expect(compileAsync).toHaveBeenCalledOnce();
  expect(hidden.material).toBe(original);
  expect(hidden.visible).toBe(false);
  expect(progress).not.toHaveBeenCalled();
});

it("prepares offscreen indoor meshes without changing hidden groups", async () => {
  const scene = new Scene();
  const offscreen = new Mesh(new BoxGeometry());
  offscreen.position.x = 1000;
  const hidden = new Mesh(new BoxGeometry());
  hidden.visible = false;
  scene.add(offscreen, hidden);
  const prepared: Object3D[][] = [];
  const compileAsync = vi.fn(async (object: Object3D) => {
    prepared.push(compiledMeshes(object));
  });
  await precompileSceneMeshes(
    { compileAsync },
    scene,
    new PerspectiveCamera(),
    () => true,
    () => {},
    { includeOffscreen: true },
  );
  expect(compileAsync).toHaveBeenCalledOnce();
  expect(prepared).toEqual([[offscreen]]);
  expect(hidden.visible).toBe(false);
});
