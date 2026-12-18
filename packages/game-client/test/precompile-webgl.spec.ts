import { afterEach, expect, it, vi } from "vitest";
import {
  BoxGeometry,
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
  hasPendingSceneCompiles,
  precompile,
  precompileSceneMeshes,
  waitForSceneCompiles,
} from "../src/hooks/use-precompiled";

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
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
    { cityRadius: 100 },
  );
  active = false;
  await pending;
  expect(compileAsync).not.toHaveBeenCalled();
  expect(mesh.visible).toBe(true);
});

it("warms nearby streets behind the camera without uploading the entire city", async () => {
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
    { cityRadius: 100 },
  );
  expect(prepared).toEqual([[near, instances]]);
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
    { cityRadius: 100 },
  );
  expect(prepared[1]).toEqual([near, instances, ahead]);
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
  { backend: { isWebGPUBackend: true }, expected: 8 },
  { backend: { isWebGLBackend: true, parallel: {} }, expected: 4 },
  { backend: { isWebGLBackend: true, parallel: null }, expected: 1 },
])(
  "warms each city object once across $expected passes and restores materials before yielding",
  async ({ backend, expected }) => {
    const scene = new Scene();
    const camera = new PerspectiveCamera();
    const meshes = Array.from({ length: 9 }, () => new Mesh(new BoxGeometry()));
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
      { cityRadius: 100 },
    );
    if (expected > 1) {
      expect(passes).toHaveLength(0);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(passes).toHaveLength(2);
      [...meshes, hidden].forEach((mesh, index) => expect(mesh.material).toBe(materials[index]));
      await vi.waitFor(() => expect(passes).toHaveLength(expected));
    }
    expect(passes).toHaveLength(expected);
    expect(passes.flat()).toHaveLength(meshes.length);
    expect(new Set(passes.flat())).toEqual(new Set(meshes));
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
    { cityRadius: 100 },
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
