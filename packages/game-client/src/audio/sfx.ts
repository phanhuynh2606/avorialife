import { VEHICLES, type VehicleCode } from "@avoria/game-config";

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

// Màu tiếng máy từng dòng xe (tổng hợp WebAudio, chờ file thu thật): Hz không tải/vòng tua tối đa,
// bộ lọc thông thấp mở theo ga cho khỏi rè, detune (cent) tạo tiếng gằn, sub = sóng trầm nửa tần số.
type EngineSound = {
  wave: OscillatorType;
  hz: readonly [idle: number, max: number];
  cutoff: readonly [idle: number, max: number];
  detune: number;
  sub: number;
  gain: readonly [idle: number, max: number];
};
const ELECTRIC: EngineSound = { wave: "sine", hz: [180, 820], cutoff: [2400, 4200], detune: 6, sub: 0, gain: [0.004, 0.022] };
const MOTORBIKE: EngineSound = { wave: "triangle", hz: [48, 150], cutoff: [700, 1500], detune: 14, sub: 0.3, gain: [0.016, 0.05] };
const CAR: EngineSound = { wave: "sawtooth", hz: [34, 105], cutoff: [260, 900], detune: 9, sub: 0.6, gain: [0.016, 0.05] };
const ENGINE_SOUNDS: Partial<Record<VehicleCode, EngineSound>> = {
  adventure: { ...MOTORBIKE, wave: "sawtooth", hz: [42, 165], cutoff: [600, 1700] },
  jeep: { ...CAR, hz: [28, 85], cutoff: [220, 700], sub: 0.8 },
  fullsize_suv: { ...CAR, hz: [29, 88], cutoff: [230, 750], sub: 0.8 },
  suv: { ...CAR, hz: [30, 92], cutoff: [240, 800], sub: 0.75 },
  muscle: { ...CAR, hz: [30, 135], cutoff: [320, 1500], detune: 22, sub: 0.9, gain: [0.022, 0.065] },
  sport: { ...CAR, hz: [44, 190], cutoff: [450, 2300], detune: 16, sub: 0.4, gain: [0.018, 0.06] },
  supercar: { ...CAR, hz: [52, 230], cutoff: [550, 2800], detune: 18, sub: 0.35, gain: [0.02, 0.065] },
  coupe: { ...CAR, hz: [42, 175], cutoff: [420, 2100], detune: 14, sub: 0.45, gain: [0.018, 0.058] },
  classic: { ...CAR, wave: "square", hz: [26, 70], cutoff: [300, 650], detune: 5, sub: 0.5, gain: [0.012, 0.035] },
};

function engineSound(code: VehicleCode): EngineSound | null {
  const def = VEHICLES[code];
  if (!def || def.kind === "bicycle") return null;
  if (def.energy === "electric") return ELECTRIC;
  return ENGINE_SOUNDS[code] ?? (def.kind === "car" ? CAR : MOTORBIKE);
}

export function createEngine(code: VehicleCode) {
  const sound = engineSound(code);
  let engine: { voices: OscillatorNode[]; filter: BiquadFilterNode; gain: GainNode } | undefined;
  let stopped = false;
  let lastRatio = -1;
  return {
    setSpeed(mps: number, max: number) {
      if (!sound || stopped || !Number.isFinite(mps) || !Number.isFinite(max) || max <= 0) return;
      const output = getAudioOutput("sfx");
      if (!output) return;
      const { context: audio, gain: sfx } = output;
      const ratio = Math.min(1, Math.max(0, Math.abs(mps) / max));
      if (!engine) {
        // Một xe tại một thời điểm để vòng đời đổi xe không chồng tiếng máy.
        if (activeEngine || !volumes.sfx) return;
        const gain = audio.createGain();
        gain.gain.value = 0;
        const filter = audio.createBiquadFilter();
        filter.type = "lowpass";
        filter.Q.value = 0.8;
        filter.frequency.value = sound.cutoff[0];
        filter.connect(gain).connect(sfx);
        const voices = [-sound.detune, sound.detune].map((detune) => {
          const osc = audio.createOscillator();
          osc.type = sound.wave;
          osc.detune.value = detune;
          osc.connect(filter);
          return osc;
        });
        if (sound.sub > 0) {
          const sub = audio.createOscillator();
          const level = audio.createGain();
          sub.type = "sine";
          level.gain.value = sound.sub;
          sub.connect(level).connect(filter);
          voices.push(sub);
        }
        voices.forEach((osc) => osc.start());
        activeEngine = gain;
        engine = { voices, filter, gain };
      }
      if (Math.abs(ratio - lastRatio) < 0.01 && ratio !== 0 && ratio !== 1) return;
      if (ratio === lastRatio) return;
      lastRatio = ratio;
      const time = audio.currentTime;
      const lerp = ([a, b]: readonly [number, number]) => a + (b - a) * ratio;
      const hz = lerp(sound.hz);
      engine.voices.forEach((osc, i) =>
        osc.frequency.setTargetAtTime(i < 2 ? hz : hz / 2, time, 0.06),
      );
      engine.filter.frequency.setTargetAtTime(lerp(sound.cutoff), time, 0.08);
      engine.gain.gain.setTargetAtTime(lerp(sound.gain), time, 0.06);
    },
    stop() {
      stopped = true;
      if (!engine) return;
      engine.voices.forEach((osc) => { osc.stop(); osc.disconnect(); });
      engine.filter.disconnect();
      engine.gain.disconnect();
      activeEngine = undefined;
      engine = undefined;
    },
  };
}
