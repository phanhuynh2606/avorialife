import { afterEach, beforeEach, expect, it, vi } from "vitest";

const audit = vi.hoisted(() => ({
  packet: { bytes: 10_219_564 },
  build: vi.fn(),
  updates: [] as unknown[],
}));
vi.mock("react", () => ({
  useState: (initial: unknown) => [
    initial,
    (next: unknown) => audit.updates.push(next),
  ],
  useEffect: (effect: () => void) => effect(),
}));
vi.mock("../src/hanoi/hang-hanh/scene-data", () => ({
  buildHangHanhData: () => {
    audit.build();
    return audit.packet;
  },
  hangHanhBuffers: (data: { bytes: number }) => [{ byteLength: data.bytes }],
}));

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubGlobal("Worker", undefined);
  audit.packet.bytes = 10_219_564;
  audit.build.mockClear();
  audit.updates.length = 0;
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
async function flush() {
  await Promise.resolve();
  await Promise.resolve();
}

it("shares one pending worker across consumers and retains a fitting packet", async () => {
  const workers: FakeWorker[] = [];
  class FakeWorker {
    onmessage:
      ((event: { data: { hangHanh: typeof audit.packet } }) => void) | null =
      null;
    onerror: unknown;
    onmessageerror: unknown;
    terminate = vi.fn();
    postMessage = vi.fn();
    constructor() {
      workers.push(this);
    }
  }
  vi.stubGlobal("Worker", FakeWorker);
  const { useHangHanhData } = await import("../src/hooks/use-hang-hanh-data");
  useHangHanhData();
  useHangHanhData();
  expect(workers).toHaveLength(1);
  workers[0]!.onmessage!({ data: { hangHanh: audit.packet } });
  await flush();
  expect(audit.updates).toEqual([audit.packet, audit.packet]);
  expect(useHangHanhData()).toBe(audit.packet);
  expect(workers).toHaveLength(1);
  expect(workers[0]!.terminate).toHaveBeenCalledOnce();
  expect(audit.build).not.toHaveBeenCalled();
});

it.each([10_219_564, 24 * 1024 ** 2])(
  "retains a %i-byte fallback packet within the runtime budget",
  async (bytes) => {
    audit.packet.bytes = bytes;
    const { useHangHanhData } = await import("../src/hooks/use-hang-hanh-data");
    useHangHanhData();
    await flush();
    expect(useHangHanhData()).toBe(audit.packet);
    expect(audit.build).toHaveBeenCalledOnce();
  },
);

it("delivers oversized data to its current consumer without retaining data or its resolved promise", async () => {
  audit.packet.bytes = 24 * 1024 ** 2 + 1;
  const { useHangHanhData } = await import("../src/hooks/use-hang-hanh-data");
  useHangHanhData();
  await flush();
  expect(audit.updates).toEqual([audit.packet]);
  expect(useHangHanhData()).toBeUndefined();
  await flush();
  expect(audit.build).toHaveBeenCalledTimes(2);
});
