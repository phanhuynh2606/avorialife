import type { VehicleKind } from "@avoria/game-config";

const DEFAULT_VOLUMES = { music: 1, sfx: 1, voice: 1 };
const STORAGE_KEY = "avoria.audio.volumes";
export type AudioBus = keyof typeof DEFAULT_VOLUMES;
export type SfxName = "plant" | "water" | "harvest" | "coin" | "horn" | "bell";
const BUS_NAMES: AudioBus[] = ["music", "sfx", "voice"];
type Volumes = Readonly<typeof DEFAULT_VOLUMES>;
type AudioOutput = { context: AudioContext; gain: GainNode };

let context: AudioContext | undefined;
let buses: Record<AudioBus, GainNode> | undefined;
let activeEngine: GainNode | undefined;
let volumes: Volumes = DEFAULT_VOLUMES;
const listeners = new Set<() => void>();

export const getAudioVolumes = () => volumes;
export const getDefaultAudioVolumes = () => DEFAULT_VOLUMES;
export function subscribeAudioVolumes(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function validVolume(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(1, Math.max(0, value))
    : fallback;
}

export function setAudioVolume(bus: AudioBus, value: number) {
  const next = validVolume(value, volumes[bus]);
  if (next === volumes[bus]) return;
  volumes = { ...volumes, [bus]: next };
  if (context && buses)
    buses[bus].gain.setTargetAtTime(next, context.currentTime, 0.02);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(volumes));
  } catch {
    // Chế độ riêng tư vẫn cho chỉnh âm lượng trong phiên hiện tại.
  }
  listeners.forEach((listener) => listener());
}

function syncVisibility() {
  if (!context) return;
  void (document.hidden ? context.suspend() : context.resume()).catch(
    () => undefined,
  );
}

function unlock() {
  if (document.hidden) return;
  try {
    if (!context) {
      if (!window.AudioContext) return;
      context = new AudioContext();
      const master = context.createGain();
      master.connect(context.destination);
      buses = {
        music: context.createGain(),
        sfx: context.createGain(),
        voice: context.createGain(),
      };
      for (const name of BUS_NAMES) {
        buses[name].gain.value = volumes[name];
        buses[name].connect(master);
      }
      document.addEventListener("visibilitychange", syncVisibility);
    }
    if (context.state === "running") return;
    void context
      .resume()
      .then(() => {
        if (document.hidden) syncVisibility();
      })
      .catch(() => undefined);
  } catch {
    // Trình duyệt không hỗ trợ WebAudio vẫn chạy game bình thường.
  }
}

if (typeof window !== "undefined") {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") ?? {};
    volumes = {
      music: validVolume(saved.music, DEFAULT_VOLUMES.music),
      sfx: validVolume(saved.sfx, DEFAULT_VOLUMES.sfx),
      voice: validVolume(saved.voice, DEFAULT_VOLUMES.voice),
    };
  } catch {
    // Dữ liệu hỏng hoặc storage bị chặn thì dùng âm lượng mặc định.
  }
  // Ghi nhận cả thao tác xảy ra trước khi callback API hoặc lượt chơi chạy xong.
  window.addEventListener(
    "pointerdown",
    (event) => {
      if (event.isTrusted && event.pointerType === "mouse") unlock();
    },
    true,
  );
  window.addEventListener(
    "pointerup",
    (event) => {
      if (event.isTrusted && event.pointerType !== "mouse") unlock();
    },
    true,
  );
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.isTrusted) unlock();
    },
    true,
  );
}

export function getAudioOutput(bus: AudioBus): AudioOutput | undefined {
  if (typeof document === "undefined" || document.hidden) return undefined;
  if (
    (!context || context.state !== "running") &&
    navigator.userActivation?.isActive
  )
    unlock();
  return context && buses ? { context, gain: buses[bus] } : undefined;
}

function tone(
  output: AudioOutput,
  from: number,
  to: number,
  duration: number,
  volume: number,
  type: OscillatorType,
  delay = 0,
) {
  const { context: audio, gain } = output;
  const start = audio.currentTime + delay;
  const oscillator = audio.createOscillator();
  const envelope = audio.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(from, start);
  oscillator.frequency.exponentialRampToValueAtTime(to, start + duration);
  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.linearRampToValueAtTime(volume, start + 0.012);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(envelope).connect(gain);
  oscillator.onended = () => {
    oscillator.disconnect();
    envelope.disconnect();
  };
  oscillator.start(start);
  oscillator.stop(start + duration);
}

export function playSfx(name: SfxName) {
  if (!volumes.sfx) return;
  const output = getAudioOutput("sfx");
  if (!output) return;
  switch (name) {
    case "plant":
      tone(output, 380, 125, 0.13, 0.15, "triangle");
      break;
    case "water":
      [700, 950, 630, 1100].forEach((pitch, i) =>
        tone(output, pitch, pitch / 2, 0.12, 0.07, "sine", i * 0.045),
      );
      break;
    case "harvest":
      [440, 554, 660].forEach((pitch, i) =>
        tone(output, pitch, pitch, 0.16, 0.09, "triangle", i * 0.06),
      );
      break;
    case "coin":
      [1047, 1568].forEach((pitch, i) =>
        tone(output, pitch, pitch, 0.19, 0.11, "sine", i * 0.06),
      );
      break;
    case "horn":
      tone(output, 370, 350, 0.24, 0.13, "square");
      tone(output, 465, 440, 0.24, 0.08, "triangle");
      break;
    case "bell":
      tone(output, 1650, 1640, 0.35, 0.12, "sine");
      tone(output, 2640, 2625, 0.21, 0.04, "sine");
      break;
  }
}

export function createEngine(kind: VehicleKind) {
  const motorbike = kind === "motorbike";
  const audible = motorbike || kind === "car";
  let engine: { oscillator: OscillatorNode; gain: GainNode } | undefined;
  let stopped = false;
  let lastRatio = -1;
  return {
    setSpeed(mps: number, max: number) {
      if (
        !audible ||
        stopped ||
        !Number.isFinite(mps) ||
        !Number.isFinite(max) ||
        max <= 0
      )
        return;
      const output = getAudioOutput("sfx");
      if (!output) return;
      const { context: audio, gain: sfx } = output;
      const ratio = Math.min(1, Math.max(0, Math.abs(mps) / max));
      if (!engine) {
        // Một xe tại một thời điểm để vòng đời đổi xe không chồng tiếng máy.
        if (activeEngine || !volumes.sfx) return;
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        oscillator.type = motorbike ? "triangle" : "sawtooth";
        oscillator.frequency.value = motorbike ? 52 : 34;
        gain.gain.value = 0;
        oscillator.connect(gain).connect(sfx);
        oscillator.start();
        activeEngine = gain;
        engine = { oscillator, gain };
      }
      if (Math.abs(ratio - lastRatio) < 0.01 && ratio !== 0 && ratio !== 1)
        return;
      if (ratio === lastRatio) return;
      lastRatio = ratio;
      const time = audio.currentTime;
      engine.oscillator.frequency.setTargetAtTime(
        (motorbike ? 52 : 34) + ratio * (motorbike ? 109 : 74),
        time,
        0.06,
      );
      engine.gain.gain.setTargetAtTime(0.012 + ratio * 0.043, time, 0.06);
    },
    stop() {
      stopped = true;
      if (!engine) return;
      engine.oscillator.stop();
      engine.oscillator.disconnect();
      engine.gain.disconnect();
      activeEngine = undefined;
      engine = undefined;
    },
  };
}
