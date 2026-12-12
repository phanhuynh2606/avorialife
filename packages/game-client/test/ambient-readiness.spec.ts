import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as THREE from "three/webgpu";
import { createGameBridge } from "../src/bridge";
import { HanoiAmbient } from "../src/hanoi/HanoiAmbient";
import { NpcRideDrivers } from "../src/hanoi/NpcRideDrivers";

const audit = vi.hoisted(() => ({
  ready: false,
  prepared: [] as THREE.Object3D[],
  frames: [] as ((
    state: { camera: THREE.PerspectiveCamera },
    dt: number,
  ) => void)[],
  cleanup: [] as (() => void)[],
}));
vi.mock("react", () => ({
  // React StrictMode invokes the memo factory twice and keeps the first result.
  useMemo: (create: () => unknown) => {
    const value = create();
    create();
    return value;
  },
  useState: (initial: unknown) => [initial, vi.fn()],
  useEffect: () => {},
}));
vi.mock("@react-three/fiber", () => ({
  useFrame: (frame: (typeof audit.frames)[number]) => audit.frames.push(frame),
}));
vi.mock("../src/hooks/use-precompiled", () => ({
  usePrecompiled: (object: THREE.Object3D) => {
    audit.prepared.push(object);
    return audit.ready;
  },
}));
vi.mock("../src/hooks/use-player-pos", () => ({
  usePlayerPos: () => new THREE.Vector3(),
}));
vi.mock("../src/hooks/use-ambient-vehicle-models", () => ({
  useAmbientVehicleModels: () => [],
}));
vi.mock("../src/hooks/use-dispose", () => ({
  useDispose: (value: unknown, dispose: (value: unknown) => void) =>
    audit.cleanup.push(() => dispose(value)),
}));
beforeEach(() => {
  audit.ready = false;
  audit.prepared.length = 0;
  audit.frames.length = 0;
});
afterEach(() => {
  audit.cleanup.splice(0).forEach((cleanup) => cleanup());
});

it("prepares the entire traffic group before showing or animating its instances", () => {
  const element = HanoiAmbient({
    paths: { vehicles: [], walkers: [] },
    tier: "Trung",
  });
  const { object, visible } = element.props as {
    object: THREE.Group;
    visible: boolean;
  };
  expect(audit.prepared).toEqual([object]);
  expect(object.children).toHaveLength(3);
  expect(visible).toBe(false);
  const meshes = object.children as THREE.InstancedMesh[];
  meshes.forEach((mesh) => {
    mesh.count = 1;
  });
  audit.frames[0]!({ camera: new THREE.PerspectiveCamera() }, 0.1);
  expect(meshes.map((mesh) => mesh.count)).toEqual([1, 1, 1]);
});

it("shows the traffic group only after its preparation finishes", () => {
  audit.ready = true;
  const element = HanoiAmbient({
    paths: { vehicles: [], walkers: [] },
    tier: "Trung",
  });
  const { object, visible } = element.props as {
    object: THREE.Group;
    visible: boolean;
  };
  expect(audit.prepared).toEqual([object]);
  expect(visible).toBe(true);
});

it.each([false, true])(
  "keeps ride drivers' visibility tied to preparation: %s",
  (ready) => {
    audit.ready = ready;
    const element = NpcRideDrivers({ bridge: createGameBridge() });
    const { object, visible } = element.props as {
      object: THREE.InstancedMesh;
      visible: boolean;
    };
    expect(audit.prepared).toEqual([object]);
    expect(object.isInstancedMesh).toBe(true);
    expect(visible).toBe(ready);
  },
);
