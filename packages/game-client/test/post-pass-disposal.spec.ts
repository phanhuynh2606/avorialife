import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as THREE from "three/webgpu";
import { Post } from "../src/world";
import { HangHanhPost } from "../src/hanoi/hang-hanh/HangHanhScene";

const audit = vi.hoisted(() => ({
  context: undefined as unknown,
  nodes: [] as THREE.Node[],
  layouts: [] as (() => void)[],
  disposers: [] as (() => void)[],
}));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useMemo: (create: () => unknown) => create(),
  useLayoutEffect: (effect: () => (() => void) | void) => {
    const cleanup = effect();
    if (cleanup) audit.layouts.push(cleanup);
  },
}));
vi.mock("@react-three/fiber", async (original) => ({
  ...(await original<typeof import("@react-three/fiber")>()),
  useThree: () => audit.context,
  useFrame: () => {},
}));
vi.mock("../src/hooks/use-dispose", () => ({
  useDispose: (value: unknown, dispose: (value: unknown) => void) =>
    audit.disposers.push(() => dispose(value)),
}));
vi.mock("three/tsl", async (original) => {
  const module = await original<typeof import("three/tsl")>();
  return {
    ...module,
    pass: (...args: Parameters<typeof module.pass>) => {
      const node = module.pass(...args);
      audit.nodes.push(node);
      return node;
    },
    rtt: (...args: Parameters<typeof module.rtt>) => {
      const node = module.rtt(...args);
      audit.nodes.push(node);
      return node;
    },
  };
});
vi.mock("three/addons/tsl/display/GTAONode.js", async (original) => {
  const module =
    await original<typeof import("three/addons/tsl/display/GTAONode.js")>();
  return {
    ...module,
    ao: (...args: Parameters<typeof module.ao>) => {
      const node = module.ao(...args);
      audit.nodes.push(node);
      return node;
    },
  };
});
vi.mock("three/addons/tsl/display/BloomNode.js", async (original) => {
  const module =
    await original<typeof import("three/addons/tsl/display/BloomNode.js")>();
  return {
    ...module,
    bloom: (...args: Parameters<typeof module.bloom>) => {
      const node = module.bloom(...args);
      audit.nodes.push(node);
      return node;
    },
  };
});

async function unmount() {
  audit.layouts.splice(0).forEach((cleanup) => cleanup());
  audit.disposers.splice(0).forEach((dispose) => dispose());
  await new Promise<void>((resolve) => queueMicrotask(resolve));
}
beforeEach(() => {
  audit.nodes.length = 0;
  audit.context = {
    gl: {
      samples: 4,
      toneMapping: THREE.ACESFilmicToneMapping,
      outputColorSpace: THREE.SRGBColorSpace,
      getOutputBufferType: () => THREE.HalfFloatType,
      getRenderTarget: () => null,
      setRenderTarget: vi.fn(),
      compileAsync: vi.fn(async () => {}),
    },
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(),
  };
});
afterEach(unmount);

it.each([
  { label: "Post", mount: () => Post({ aoOn: false, grade: true }), count: 1 },
  {
    label: "Post with AO/FXAA",
    mount: () => Post({ aoOn: true, grade: true }),
    count: 3,
  },
  {
    label: "HangHanhPost",
    mount: () => HangHanhPost({ hour: 20, bloomOn: false }),
    count: 1,
  },
  {
    label: "HangHanhPost with bloom",
    mount: () => HangHanhPost({ hour: 20, bloomOn: true }),
    count: 2,
  },
])(
  "$label disposes every owned pass, including generated intermediate textures",
  async ({ mount, count }) => {
    mount();
    expect(audit.nodes).toHaveLength(count);
    const disposed = audit.nodes.map(() => vi.fn());
    audit.nodes.forEach((node, index) =>
      node.addEventListener("dispose", disposed[index]!),
    );
    await unmount();
    disposed.forEach((callback) => expect(callback).toHaveBeenCalledOnce());
  },
);
