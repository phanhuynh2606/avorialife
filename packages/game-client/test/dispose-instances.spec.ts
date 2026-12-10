import { expect, it, vi } from "vitest";
import {
  BoxGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
} from "three/webgpu";
import { disposeModelObjects } from "../src/dispose-model-objects";
import { useDisposeMeshes } from "../src/hooks/use-dispose-meshes";

const lifecycle = vi.hoisted(() => ({ dispose: () => {} }));
vi.mock("react", () => ({
  useMemo: (create: () => unknown) => create(),
  useLayoutEffect: (mount: () => void) => mount(),
}));
vi.mock("../src/hooks/use-dispose", () => ({
  useDispose: <T>(value: T, dispose: (value: T) => void) => {
    lifecycle.dispose = () => dispose(value);
  },
}));

it("releases every cloned mesh renderer record without destroying shared GLTF assets", () => {
  const geometry = new BoxGeometry();
  const material = new MeshBasicMaterial();
  const source = new Group();
  source.add(new Mesh(geometry, material));
  const copy = source.clone(true);
  const released = vi.fn();
  copy.children[0]!.addEventListener("dispose" as never, released);
  const geometryDisposed = vi.spyOn(geometry, "dispose");
  const materialDisposed = vi.spyOn(material, "dispose");
  disposeModelObjects(copy);
  expect(released).toHaveBeenCalledOnce();
  expect(geometryDisposed).not.toHaveBeenCalled();
  expect(materialDisposed).not.toHaveBeenCalled();
  expect(copy.children[0]).not.toBe(source.children[0]);
  geometry.dispose();
  material.dispose();
});

it("frees instance buffers after refs clear while retaining shared geometry and material", () => {
  const geometry = new BoxGeometry();
  const material = new MeshBasicMaterial();
  const mesh = new InstancedMesh(geometry, material, 2);
  const disposeMesh = vi.spyOn(mesh, "dispose");
  const disposeGeometry = vi.spyOn(geometry, "dispose");
  const disposeMaterial = vi.spyOn(material, "dispose");
  let ref: InstancedMesh | null = mesh;
  useDisposeMeshes(() => [ref]);
  expect(disposeMesh).not.toHaveBeenCalled();
  ref = null;
  lifecycle.dispose();
  expect(disposeMesh).toHaveBeenCalledOnce();
  expect(disposeGeometry).not.toHaveBeenCalled();
  expect(disposeMaterial).not.toHaveBeenCalled();
  geometry.dispose();
  material.dispose();
});
