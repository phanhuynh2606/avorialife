import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as THREE from "three/webgpu";
import { createGameBridge } from "../src/bridge";
import { WALKER_URLS } from "../src/hanoi/ambient-vehicles";
import { HanoiAmbient } from "../src/hanoi/HanoiAmbient";
import { NpcRideDrivers } from "../src/hanoi/NpcRideDrivers";

const audit = vi.hoisted(() => ({
  ready: false,
  walkersFailed: false,
  prepared: [] as THREE.Object3D[],
  frames: [] as ((
    state: { camera: THREE.PerspectiveCamera; clock: { elapsedTime: number } },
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
  useContext: () => [],
  createContext: () => ({ Provider: () => null }),
}));
vi.mock("@react-three/fiber", () => ({
  useFrame: (frame: (typeof audit.frames)[number]) => audit.frames.push(frame),
}));
vi.mock("../src/vehicles/TireTrails", () => ({ useTirePool: () => null }));
vi.mock("../src/hooks/use-precompiled", () => ({
  usePrecompiled: (object: THREE.Object3D) => {
    audit.prepared.push(object);
    return audit.ready;
  },
}));
vi.mock("../src/hooks/use-player-pos", () => ({
  usePlayerPos: () => new THREE.Vector3(),
  usePlayerVehicle: () => ({ code: null, yaw: 0, speed: 0 }),
}));
vi.mock("../src/hooks/use-ambient-vehicle-models", () => ({
  useAmbientVehicleModels: (urls: string[]) =>
    urls.map((url) => {
      if (!url.includes("/walkers/") || audit.walkersFailed) return undefined;
      const material = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
      return new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), material));
    }),
}));
vi.mock("../src/hooks/use-dispose", () => ({
  useDispose: (value: unknown, dispose: (value: unknown) => void) =>
    audit.cleanup.push(() => dispose(value)),
}));
beforeEach(() => {
  audit.ready = false;
  audit.walkersFailed = false;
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
  expect(object.children).toHaveLength(2 + WALKER_URLS.length);
  expect(visible).toBe(false);
  const meshes = object.children as THREE.InstancedMesh[];
  meshes.forEach((mesh) => {
    mesh.count = 1;
  });
  audit.frames[0]!(
    { camera: new THREE.PerspectiveCamera(), clock: { elapsedTime: 0 } },
    0.1,
  );
  expect(meshes.map((mesh) => mesh.count)).toEqual(meshes.map(() => 1));
});

it("keeps cars and motorbikes on low quality without the pedestrian batch", () => {
  const element = HanoiAmbient({
    paths: { vehicles: [], walkers: [] },
    tier: "Thấp",
  });
  const { object } = element.props as { object: THREE.Group };
  expect(object.children).toHaveLength(2);
});

it("leaves the pavement empty when a walker model fails to load", () => {
  audit.walkersFailed = true;
  const element = HanoiAmbient({
    paths: { vehicles: [], walkers: [] },
    tier: "Cao",
  });
  const { object } = element.props as { object: THREE.Group };
  expect(object.children).toHaveLength(2);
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

it("reduces traffic off-screen between rush hours without rebuilding the fleet", () => {
  audit.ready = true;
  const vehicles = Array.from({ length: 19 }, (_, i) => {
    const x = (i - 9) * 8;
    return {
      a: { x, y: 90 },
      b: { x, y: 130 },
      length: 40,
      yaw: 0,
      links: [{ to: i }],
    };
  });
  const { object } = HanoiAmbient({
    paths: { vehicles, walkers: [] },
    tier: "Trung",
  }).props as { object: THREE.Group };
  const counts = () =>
    object.children.slice(0, 2).map((mesh) => (mesh as THREE.InstancedMesh).count);
  const camera = new THREE.PerspectiveCamera(100, 1);
  const step = () =>
    audit.frames[0]!({ camera, clock: { elapsedTime: 0 } }, 0.25);
  const clock = vi.spyOn(Date.prototype, "getUTCHours").mockReturnValue(1);
  let seed = 1209;
  const random = vi.spyOn(Math, "random").mockImplementation(() => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  });
  try {
    for (let i = 0; i < 16; i++) step();
    expect(counts()).toEqual([7, 12]);
    camera.rotation.y = Math.PI;
    clock.mockReturnValue(16);
    step();
    expect(counts()).toEqual([7, 12]);
    camera.rotation.y = 0;
    step();
    expect(counts()).toEqual([2, 4]);
    clock.mockReturnValue(11);
    step();
    expect(counts()).toEqual([3, 5]);
  } finally {
    clock.mockRestore();
    random.mockRestore();
  }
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
