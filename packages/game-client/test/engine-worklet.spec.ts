import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

const param = () => ({ value: 0, setTargetAtTime: vi.fn() });
const withWorklet = (audioWorklet: unknown) => ({ audioWorklet }) as unknown as BaseAudioContext;

// Context giống audio.spec.ts nhưng có audioWorklet và AudioWorkletNode để thử đường worklet thật.
function mockContext() {
  const context = {
    createDynamicsCompressor: vi.fn(() => ({ connect: vi.fn(), threshold: { value: 0 }, ratio: { value: 0 } })),
    destination: {},
    currentTime: 0,
    state: "running",
    createGain: vi.fn(() => ({ connect: vi.fn((node: unknown) => node), disconnect: vi.fn(), gain: param() })),
    createOscillator: vi.fn(() => ({
      connect: vi.fn((node: unknown) => node),
      disconnect: vi.fn(),
      frequency: param(),
      detune: { value: 0 },
      start: vi.fn(),
      stop: vi.fn(),
    })),
    createBiquadFilter: vi.fn(() => ({
      connect: vi.fn((node: unknown) => node),
      disconnect: vi.fn(),
      type: "",
      Q: { value: 0 },
      frequency: param(),
    })),
    resume: vi.fn(async () => {}),
    suspend: vi.fn(async () => {}),
    audioWorklet: { addModule: vi.fn(async () => {}) },
  };
  const Context = vi.fn(function () {
    return context;
  });
  vi.stubGlobal("window", Object.assign(new EventTarget(), { AudioContext: Context }));
  vi.stubGlobal("AudioContext", Context);
  vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false }));
  vi.stubGlobal("navigator", { userActivation: { isActive: true } });
  vi.stubGlobal("localStorage", { getItem: () => "{}", setItem: vi.fn() });
  const nodes: Worklet[] = [];
  class Worklet {
    parameters = new Map(["hz", "wind", "detune", "sub", "wave"].map((name) => [name, param()]));
    connect = vi.fn((node: unknown) => node);
    disconnect = vi.fn();
    constructor(
      readonly context: unknown,
      readonly name: string,
      readonly options?: AudioWorkletNodeOptions,
    ) {
      nodes.push(this);
    }
  }
  vi.stubGlobal("AudioWorkletNode", Worklet);
  // Gọi sau khi context đã mở và trước setSpeed: động cơ tạo gain riêng trước filter.
  const engineNodes = (before: number) => ({
    gain: context.createGain.mock.results[before]!.value,
    filter: context.createBiquadFilter.mock.results.at(-1)!.value,
  });
  return { context, nodes, engineNodes };
}

it("loadEngineWorklet trả false khi thiếu audioWorklet, khi addModule lỗi, khi môi trường không có AudioWorkletNode; mỗi context nạp một lần", async () => {
  const { loadEngineWorklet, engineWorkletReady } = await import("../src/audio/engine-worklet");
  expect(await loadEngineWorklet(withWorklet(undefined))).toBe(false);

  class Worklet {}
  vi.stubGlobal("AudioWorkletNode", Worklet);
  const addBlocked = vi.fn(() => Promise.reject(new Error("blob: blocked by CSP")));
  const blocked = withWorklet({ addModule: addBlocked });
  expect(await loadEngineWorklet(blocked)).toBe(false);
  expect(await loadEngineWorklet(blocked)).toBe(false);
  expect(addBlocked).toHaveBeenCalledTimes(1);
  expect(engineWorkletReady(blocked)).toBe(false);

  const addOk = vi.fn(async () => {});
  const ok = withWorklet({ addModule: addOk });
  expect(await loadEngineWorklet(ok)).toBe(true);
  expect(await loadEngineWorklet(ok)).toBe(true);
  expect(addOk).toHaveBeenCalledTimes(1);
  expect(String(addOk.mock.calls[0]![0])).toMatch(/^blob:/);
  expect(engineWorkletReady(ok)).toBe(true);

  // Môi trường test không có AudioWorkletNode: không thử nạp dù context có audioWorklet.
  vi.unstubAllGlobals();
  const addHeadless = vi.fn(async () => {});
  expect(await loadEngineWorklet(withWorklet({ addModule: addHeadless }))).toBe(false);
  expect(addHeadless).not.toHaveBeenCalled();
});

it("processor trong mã nguồn chạy được: sóng theo hz và dạng wave, gió chỉ thêm nhiễu, hai kênh giống nhau, không NaN", async () => {
  const { ENGINE_WORKLET, ENGINE_WORKLET_SOURCE, ENGINE_WAVES } = await import("../src/audio/engine-worklet");
  expect(ENGINE_WORKLET_SOURCE).not.toMatch(/\bnew\s+[A-Z]/);
  let Processor!: new () => {
    process(inputs: unknown[], outputs: Float32Array[][], parameters: Record<string, number[]>): boolean;
  };
  class AudioWorkletProcessor {}
  new Function("AudioWorkletProcessor", "sampleRate", "registerProcessor", ENGINE_WORKLET_SOURCE)(
    AudioWorkletProcessor,
    48000,
    (name: string, ctor: typeof Processor) => {
      expect(name).toBe(ENGINE_WORKLET);
      Processor = ctor;
    },
  );
  // Mỗi lần chạy một processor mới để phần sóng của hai lần trùng nhau từng mẫu.
  const run = (params: Record<string, number[]>, blocks = 100) => {
    const processor = new Processor();
    const samples: number[] = [];
    let crossings = 0;
    for (let b = 0; b < blocks; b++) {
      const left = new Float32Array(128);
      const right = new Float32Array(128);
      expect(processor.process([], [[left, right]], params)).toBe(true);
      expect(right).toEqual(left);
      for (const value of left) {
        expect(Number.isFinite(value)).toBe(true);
        if (samples.length && value * samples[samples.length - 1]! < 0) crossings++;
        samples.push(value);
      }
    }
    const mean = (f: (v: number) => number) => samples.reduce((sum, v) => sum + f(v), 0) / samples.length;
    return {
      samples,
      crossings,
      rms: Math.sqrt(mean((v) => v * v)),
      loud: mean(Math.abs),
      // tỉ lệ mẫu đi lên: răng cưa đi lên gần cả vòng, tam giác và vuông nửa vòng
      rising: samples.filter((v, i) => i > 0 && v > samples[i - 1]!).length / (samples.length - 1),
    };
  };
  const tone = { hz: [30], detune: [9], sub: [0.6], wind: [0], wave: [ENGINE_WAVES.sawtooth] };
  const idle = run(tone);
  const quick = run({ ...tone, hz: [200] });
  const windy = run({ ...tone, wind: [0.8] });
  // tua cao thì số lần cắt mạch tăng theo hz; 100 khối = 12800 mẫu
  expect(idle.crossings).toBeGreaterThan(2 * 30 * (12800 / 48000) * 0.8);
  expect(quick.crossings / idle.crossings).toBeGreaterThan(4);
  expect(Math.max(...idle.samples.map(Math.abs))).toBeLessThan(4);
  // phần gió = hiệu hai lần chạy, là nhiễu có biên độ đáng kể chứ không phải 0 hay NaN
  const gust = windy.samples.map((v, i) => v - idle.samples[i]!);
  const gustRms = Math.sqrt(gust.reduce((sum, v) => sum + v * v, 0) / gust.length);
  expect(gustRms).toBeGreaterThan(0.1);
  expect(windy.rms).toBeGreaterThan(idle.rms);
  // Dạng sóng theo mã wave (detune 0, bỏ sub): hai giọng biên độ ±1 cộng lại nên đỉnh gần 2 như hai oscillator cũ.
  const saw = run({ ...tone, detune: [0], sub: [0] });
  const triangle = run({ ...tone, detune: [0], sub: [0], wave: [ENGINE_WAVES.triangle] });
  const square = run({ ...tone, detune: [0], sub: [0], wave: [ENGINE_WAVES.square] });
  expect(saw.rising).toBeGreaterThan(0.95);
  expect(triangle.rising).toBeCloseTo(0.5, 1);
  expect(square.rising).toBeCloseTo(0.5, 1);
  expect(triangle.loud).toBeCloseTo(saw.loud, 1);
  expect(square.loud).toBeGreaterThan(saw.loud * 1.8);
  expect(Math.max(...saw.samples)).toBeGreaterThan(1.9);
});

it("createEngine dùng oscillator khi worklet chưa nạp, rồi dùng AudioWorkletNode cho lần tạo sau", async () => {
  const { context, nodes } = mockContext();
  const audio = await import("../src/audio/sfx");
  const { engineWorkletReady } = await import("../src/audio/engine-worklet");

  const first = audio.createEngine("jeep");
  first.setSpeed(5, 10);
  // lần gọi đầu không chờ promise: 2 oscillator lệch detune + 1 sub kêu ngay trong lúc worklet nạp nền
  expect(context.createOscillator).toHaveBeenCalledTimes(3);
  expect(nodes).toHaveLength(0);
  await vi.waitFor(() => expect(engineWorkletReady(context)).toBe(true));
  expect(context.audioWorklet.addModule).toHaveBeenCalledTimes(1);
  expect(nodes).toHaveLength(0);
  first.stop();

  const second = audio.createEngine("sport");
  second.setSpeed(5, 10);
  expect(context.createOscillator).toHaveBeenCalledTimes(3);
  expect(nodes[0]).toMatchObject({ context, name: "avoria-engine", options: { parameterData: { detune: 16, sub: 0.4, wave: 1 } } });
  const filter = context.createBiquadFilter.mock.results.at(-1)!.value;
  expect(nodes[0]!.connect).toHaveBeenCalledWith(filter);
  // sport: hz [44, 190] ở nửa tốc độ; gió theo tỉ lệ tốc độ
  expect(nodes[0]!.parameters.get("hz")!.setTargetAtTime).toHaveBeenCalledWith(117, 0, 0.06);
  expect(nodes[0]!.parameters.get("wind")!.setTargetAtTime).toHaveBeenCalledWith(0.5, 0, 0.08);
  second.stop();

  // xe đạp và xe điện vẫn im ở cả hai đường
  for (const code of ["bicycle", "sedan_ev"] as const) {
    const quiet = audio.createEngine(code);
    quiet.setSpeed(10, 10);
    quiet.stop();
  }
  expect(context.createOscillator).toHaveBeenCalledTimes(3);
  expect(nodes).toHaveLength(1);
});

it("đường worklet giữ dạng sóng riêng của xe: motorbike tam giác (wave 0), classic vuông (wave 2)", async () => {
  const { context, nodes } = mockContext();
  const audio = await import("../src/audio/sfx");
  const { loadEngineWorklet } = await import("../src/audio/engine-worklet");
  audio.getAudioOutput("engine");
  expect(await loadEngineWorklet(context)).toBe(true);
  for (const code of ["motorbike", "classic"] as const) {
    const engine = audio.createEngine(code);
    engine.setSpeed(5, 10);
    engine.stop();
  }
  expect(context.createOscillator).not.toHaveBeenCalled();
  expect(nodes[0]).toMatchObject({ options: { parameterData: { wave: 0, detune: 14 } } });
  expect(nodes[1]).toMatchObject({ options: { parameterData: { wave: 2, detune: 5 } } });
});

it("setCabin(true) hạ cutoff 40% và gain 25% bằng setTargetAtTime 0,15 s, false trả lại", async () => {
  const { context, nodes, engineNodes } = mockContext();
  const audio = await import("../src/audio/sfx");
  const car = audio.createEngine("jeep");
  // chưa có động cơ thì không làm gì, không lỗi
  expect(() => car.setCabin(true)).not.toThrow();
  audio.getAudioOutput("engine");
  const before = context.createGain.mock.results.length;
  car.setSpeed(5, 10);
  const { filter, gain } = engineNodes(before);
  const cutoff = () => filter.frequency.setTargetAtTime.mock.calls.at(-1)! as [number, number, number];
  const level = () => gain.gain.setTargetAtTime.mock.calls.at(-1)! as [number, number, number];
  // jeep ở nửa tốc độ: cutoff 220→700, gain 0,016→0,05
  expect(cutoff()[0]).toBeCloseTo(460);
  expect(level()[0]).toBeCloseTo(0.033);

  car.setCabin(true);
  expect(cutoff()[0]).toBeCloseTo(460 * 0.6);
  expect(cutoff().slice(1)).toEqual([0, 0.15]);
  expect(level()[0]).toBeCloseTo(0.033 * 0.75);
  expect(level().slice(1)).toEqual([0, 0.15]);
  const calls = filter.frequency.setTargetAtTime.mock.calls.length;
  car.setCabin(true);
  expect(filter.frequency.setTargetAtTime).toHaveBeenCalledTimes(calls);

  // đổi tốc độ trong cabin vẫn giữ hệ số dịu
  car.setSpeed(10, 10);
  expect(cutoff()[0]).toBeCloseTo(700 * 0.6);
  expect(level()[0]).toBeCloseTo(0.05 * 0.75);
  car.setCabin(false);
  expect(cutoff()[0]).toBeCloseTo(700);
  expect(level()[0]).toBeCloseTo(0.05);
  const after = filter.frequency.setTargetAtTime.mock.calls.length;
  car.setCabin(false);
  car.stop();
  expect(() => car.setCabin(true)).not.toThrow();
  expect(filter.frequency.setTargetAtTime).toHaveBeenCalledTimes(after);
});

it("stop() ngắt mọi node ở cả hai đường và trả lại chỗ cho động cơ kế", async () => {
  const { context, nodes, engineNodes } = mockContext();
  const audio = await import("../src/audio/sfx");
  const { engineWorkletReady } = await import("../src/audio/engine-worklet");
  audio.getAudioOutput("engine");

  let before = context.createGain.mock.results.length;
  const first = audio.createEngine("jeep");
  first.setSpeed(5, 10);
  await vi.waitFor(() => expect(engineWorkletReady(context)).toBe(true));
  const gasoline = engineNodes(before);
  first.stop();
  for (const osc of context.createOscillator.mock.results.map((result) => result.value)) {
    expect(osc.stop).toHaveBeenCalledTimes(1);
    expect(osc.disconnect).toHaveBeenCalledTimes(1);
  }
  expect(gasoline.filter.disconnect).toHaveBeenCalledTimes(1);
  expect(gasoline.gain.disconnect).toHaveBeenCalledTimes(1);
  expect(nodes).toHaveLength(0);

  before = context.createGain.mock.results.length;
  const second = audio.createEngine("suv");
  second.setSpeed(5, 10);
  expect(context.createOscillator).toHaveBeenCalledTimes(3);
  expect(nodes).toHaveLength(1);
  const diesel = engineNodes(before);
  second.stop();
  expect(nodes[0]!.disconnect).toHaveBeenCalledTimes(1);
  expect(diesel.filter.disconnect).toHaveBeenCalledTimes(1);
  expect(diesel.gain.disconnect).toHaveBeenCalledTimes(1);

  const third = audio.createEngine("classic");
  third.setSpeed(5, 10);
  expect(context.createBiquadFilter).toHaveBeenCalledTimes(3);
  third.stop();
});
