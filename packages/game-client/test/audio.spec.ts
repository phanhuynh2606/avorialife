import { afterEach, expect, it, vi } from "vitest";

it("pans nearby horns along camera right and attenuates distant horns", async () => {
  const { hornMix } = await import("../src/audio/sfx");
  expect(hornMix(0, 0, 1, 0)).toEqual({ pan: 0, volume: 1 });
  expect(hornMix(10, 0, 1, 0)).toEqual({ pan: 1, volume: 0.5 });
  expect(hornMix(10, 0, -1, 0).pan).toBe(-1);
  expect(hornMix(0, 20, 0, -1).volume).toBeLessThan(0.5);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

it("defers the first mouse unlock on canvas until after paint", async () => {
  const Context = vi.fn(function () {
    return { createDynamicsCompressor: () => ({ threshold: {}, ratio: {}, connect: vi.fn() }),
      createGain: () => ({ gain: {}, connect: vi.fn() }), state: "running" };
  });
  const listen = vi.fn();
  class Canvas {}
  vi.stubGlobal("HTMLCanvasElement", Canvas);
  vi.stubGlobal("window", { AudioContext: Context, addEventListener: listen });
  vi.stubGlobal("AudioContext", Context);
  vi.stubGlobal("navigator", { userActivation: { isActive: true } });
  vi.stubGlobal("document", new EventTarget());
  const frame = vi.fn();
  vi.stubGlobal("requestAnimationFrame", frame);
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  await import("../src/audio/output");
  const down = listen.mock.calls.find(([name]) => name === "pointerdown")![1];
  down({ isTrusted: true, pointerType: "mouse", target: new Canvas() });
  expect(Context).not.toHaveBeenCalled();
  frame.mock.calls[0]![0]();
  expect(Context).not.toHaveBeenCalled();
  vi.runAllTimers();
  expect(Context).toHaveBeenCalledTimes(1);
});

it("mở một context sau thao tác, lưu âm lượng và giới hạn một động cơ", async () => {
  const makeGain = () => ({
    connect: vi.fn((node: unknown) => node),
    disconnect: vi.fn(),
    gain: { value: 1, setTargetAtTime: vi.fn() },
  });
  const makeOscillator = () => ({
    connect: vi.fn(() => makeGain()),
    disconnect: vi.fn(),
    frequency: { value: 0, setTargetAtTime: vi.fn() },
    detune: { value: 0 },
    start: vi.fn(),
    stop: vi.fn(),
  });
  const master = {
    connect: vi.fn(),
    threshold: { value: 0 },
    ratio: { value: 0 },
  };
  const context = {
    createDynamicsCompressor: vi.fn(() => master),
    destination: {},
    currentTime: 0,
    state: "running",
    createGain: vi.fn(makeGain),
    createOscillator: vi.fn(makeOscillator),
    createBiquadFilter: vi.fn(() => ({
      ...makeGain(),
      type: "",
      Q: { value: 0 },
      frequency: { value: 0, setTargetAtTime: vi.fn() },
    })),
    resume: vi.fn(async () => {}),
    suspend: vi.fn(async () => {}),
  };
  const Context = vi.fn(function () {
    return context;
  });
  const visibility = Object.assign(new EventTarget(), { hidden: false });
  const activation = { isActive: false };
  const storage = { getItem: () => '{"sfx":0.4}', setItem: vi.fn() };
  vi.stubGlobal(
    "window",
    Object.assign(new EventTarget(), { AudioContext: Context }),
  );
  vi.stubGlobal("AudioContext", Context);
  vi.stubGlobal("document", visibility);
  vi.stubGlobal("navigator", { userActivation: activation });
  vi.stubGlobal("localStorage", storage);
  const audio = await import("../src/audio/sfx");

  expect(audio.getAudioOutput("sfx")).toBeUndefined();
  expect(Context).not.toHaveBeenCalled();
  activation.isActive = true;
  const sfx = audio.getAudioOutput("sfx");
  expect(master.connect).toHaveBeenCalledWith(context.destination);
  expect(sfx?.gain.connect).toHaveBeenCalledWith(master);
  expect(sfx?.gain.gain.value).toBeCloseTo(0.16);
  expect(audio.getAudioOutput("voice")?.gain).not.toBe(sfx?.gain);
  const engine = audio.getAudioOutput("engine");
  expect(engine?.gain).not.toBe(sfx?.gain);
  expect(engine?.gain.gain.value).toBeCloseTo(0.16);
  expect(Context).toHaveBeenCalledTimes(1);
  const listener = vi.fn();
  const unsubscribe = audio.subscribeAudioVolumes(listener);
  audio.setAudioVolume("sfx", 2);
  expect(audio.getAudioVolumes().sfx).toBe(1);
  expect(listener).toHaveBeenCalledTimes(1);
  expect(storage.setItem).toHaveBeenCalledWith(
    "avoria.audio.volumes",
    '{"music":0.6,"sfx":1,"voice":1,"engine":0.4,"chat":0.4}',
  );
  unsubscribe();
  audio.setAudioVolume("sfx", 0);
  expect(audio.getAudioVolumes().engine).toBe(0.4);
  const chat = audio.getAudioOutput("chat");
  expect(chat?.gain).not.toBe(sfx?.gain);
  expect(chat?.gain.gain.value).toBeCloseTo(0.16);
  audio.setAudioVolume("chat", 0.25);
  expect(chat?.gain.gain.setTargetAtTime).toHaveBeenCalledWith(0.0625, 0, 0.02);
  expect(audio.getAudioVolumes().sfx).toBe(0);

  const { trackVoice } = await import("../src/audio/output");
  const music = audio.getAudioOutput("music")!.gain.gain.setTargetAtTime;
  const voice = audio.getAudioOutput("voice")!.gain;
  const first = new EventTarget() as AudioScheduledSourceNode;
  const second = new EventTarget() as AudioScheduledSourceNode;
  trackVoice(first, voice);
  trackVoice(second, voice);
  expect(music).toHaveBeenLastCalledWith(0.18, 0, 0.02);
  audio.setAudioVolume("music", 0.5);
  first.dispatchEvent(new Event("ended"));
  expect(music).toHaveBeenLastCalledWith(0.125, 0, 0.02);
  second.dispatchEvent(new Event("ended"));
  expect(music).toHaveBeenLastCalledWith(0.25, 0, 0.02);

  const bike = audio.createEngine("bicycle");
  const motorbike = audio.createEngine("motorbike");
  const car = audio.createEngine("jeep");
  for (const code of [
    "ebike",
    "car",
    "scooter_ev",
    "sedan_ev",
    "supercar_ev",
  ] as const) {
    const engine = audio.createEngine(code);
    engine.setSpeed(10, 10);
    engine.stop();
  }
  expect(context.createOscillator).not.toHaveBeenCalled();
  bike.setSpeed(5, 10);
  motorbike.setSpeed(5, 10);
  car.setSpeed(5, 10);
  // mỗi động cơ đúng 1 bộ lọc: xe đạp im, xe thứ hai chờ xe đang kêu dừng
  expect(context.createBiquadFilter).toHaveBeenCalledTimes(1);
  motorbike.stop();
  audio.setAudioVolume("engine", 0);
  expect(engine?.gain.gain.setTargetAtTime).toHaveBeenCalledWith(0, 0, 0.02);
  car.setSpeed(5, 10);
  expect(context.createBiquadFilter).toHaveBeenCalledTimes(1);
  audio.setAudioVolume("engine", 0.7);
  car.setSpeed(5, 10);
  expect(context.createBiquadFilter).toHaveBeenCalledTimes(2);
  const pitch = () =>
    context.createOscillator.mock.results
      .at(-1)!
      .value.frequency.setTargetAtTime.mock.calls.at(-1)![0];
  const carHz = pitch();
  car.stop();
  const sport = audio.createEngine("sport");
  sport.setSpeed(5, 10);
  expect(pitch()).not.toBe(carHz);
  sport.stop();

  visibility.hidden = true;
  visibility.dispatchEvent(new Event("visibilitychange"));
  expect(context.suspend).toHaveBeenCalledTimes(1);
  expect(audio.getAudioOutput("sfx")).toBeUndefined();
  visibility.hidden = false;
  visibility.dispatchEvent(new Event("visibilitychange"));
  expect(context.resume).toHaveBeenCalledTimes(1);
});
