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
  precompile,
  precompileVisibleWebGl,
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
  await precompileVisibleWebGl(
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
  await precompileVisibleWebGl(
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
  await precompileVisibleWebGl(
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
  await precompileVisibleWebGl(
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
  await precompileVisibleWebGl(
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
  await precompileVisibleWebGl(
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
  await precompileVisibleWebGl(
    { compileAsync },
    scene,
    new PerspectiveCamera(),
    () => true,
    () => {},
    true,
  );
  expect(compileAsync).toHaveBeenCalledOnce();
  expect(prepared).toEqual([[offscreen]]);
  expect(hidden.visible).toBe(false);
});
