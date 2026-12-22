import { VEHICLES, type VehicleCode } from "@avoria/game-config";
import { trackVoice, getAudioOutput, getAudioVolumes, type AudioBus, type AudioOutput } from "./output";
import { ENGINE_WAVES, ENGINE_WORKLET, engineWorkletReady, loadEngineWorklet } from "./engine-worklet";

export {
  getAudioOutput,
  getAudioVolumes,
  getDefaultAudioVolumes,
  setAudioVolume,
  subscribeAudioVolumes,
  type AudioBus,
} from "./output";
export { playSound, preloadSounds, type SoundName } from "./samples";
export { setMusic, setAmbience, setRadioAvailable, setRadioChannel, getRadioState, subscribeRadio, type MusicMood, type AmbienceKey } from "./background";

export type SfxName = "plant" | "water" | "harvest" | "coin" | "horn" | "bell" | "rabbit" | "rare_catch";
let activeEngine: GainNode | undefined;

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
  trackVoice(oscillator, gain);
  oscillator.stop(start + duration);
}

const PREVIEW_HZ = 660;
const PREVIEW_SECONDS = 0.16;
const PREVIEW_GAIN = 0.16;

export function previewVolume(bus: AudioBus) {
  if (!getAudioVolumes()[bus]) return;
  const output = getAudioOutput(bus);
  if (output) tone(output, PREVIEW_HZ, PREVIEW_HZ, PREVIEW_SECONDS, PREVIEW_GAIN, "sine");
}

export function hornMix(
  dx: number,
  dz: number,
  rightX: number,
  rightZ: number,
) {
  const distance = Math.hypot(dx, dz);
  return {
    pan: Math.max(
      -1,
      Math.min(1, (dx * rightX + dz * rightZ) / Math.max(1, distance)),
    ),
    volume: 1 / (1 + distance / 10),
  };
}

export function playSfx(name: SfxName, mix?: ReturnType<typeof hornMix>) {
  if (!getAudioVolumes().sfx) return;
  const output = getAudioOutput("sfx");
  if (!output) return;
  switch (name) {
    case "rare_catch":
      [784, 988, 1175, 1568, 1976].forEach((pitch, i) =>
        tone(output, pitch, pitch, 0.5, 0.07, "sine", i * 0.085),
      );
      break;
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
      if (mix) {
        const panner = output.context.createStereoPanner();
        panner.pan.value = mix.pan;
        const gain = output.context.createGain();
        gain.gain.value = mix.volume;
        gain.connect(panner).connect(output.gain);
        output.gain = gain;
      }
      tone(output, 370, 350, 0.24, 0.13, "square");
      tone(output, 465, 440, 0.24, 0.08, "triangle");
      break;
    case "bell":
      tone(output, 1650, 1640, 0.35, 0.12, "sine");
      tone(output, 2640, 2625, 0.21, 0.04, "sine");
      break;
    case "rabbit":
      tone(output, 410, 235, 0.08, 0.026, "triangle");
      tone(output, 365, 210, 0.09, 0.022, "triangle", 0.1);
      break;
  }
}

// Màu tiếng máy từng dòng xe (tổng hợp WebAudio, chờ file thu thật): Hz không tải/vòng tua tối đa,
// bộ lọc thông thấp mở theo ga cho khỏi rè, detune (cent) tạo tiếng gằn, sub = sóng trầm nửa tần số.
type EngineSound = {
  wave: keyof typeof ENGINE_WAVES;
  hz: readonly [idle: number, max: number];
  cutoff: readonly [idle: number, max: number];
  detune: number;
  sub: number;
  gain: readonly [idle: number, max: number];
};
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
  if (def.energy === "electric") return null;
  return ENGINE_SOUNDS[code] ?? (def.kind === "car" ? CAR : MOTORBIKE);
}

// Ở ghế lái, vỏ xe che bớt tiếng động cơ: lọc thấp kín hơn và nhỏ hơn, mượt trong 0,15 s.
const CABIN_CUTOFF = 0.6;
const CABIN_GAIN = 0.75;
const CABIN_SMOOTH = 0.15;

export function createEngine(code: VehicleCode) {
  const sound = engineSound(code);
  let engine: {
    audio: AudioContext;
    voices: OscillatorNode[];
    worklet: AudioWorkletNode | undefined;
    params: Map<string, AudioParam> | undefined;
    filter: BiquadFilterNode;
    gain: GainNode;
  } | undefined;
  let stopped = false;
  let lastRatio = -1;
  let cabin = false;
  const lerp = ([a, b]: readonly [number, number]) => a + (b - a) * lastRatio;
  return {
    setSpeed(mps: number, max: number) {
      if (!sound || stopped || !Number.isFinite(mps) || !Number.isFinite(max) || max <= 0) return;
      const output = getAudioOutput("engine");
      if (!output) return;
      const { context: audio, gain: engineBus } = output;
      const ratio = Math.min(1, Math.max(0, Math.abs(mps) / max));
      if (!engine) {
        // Một xe tại một thời điểm để vòng đời đổi xe không chồng tiếng máy.
        if (activeEngine || !getAudioVolumes().engine) return;
        const gain = audio.createGain();
        gain.gain.value = 0;
        const filter = audio.createBiquadFilter();
        filter.type = "lowpass";
        filter.Q.value = 0.8;
        filter.frequency.value = sound.cutoff[0];
        filter.connect(gain).connect(engineBus);
        const voices: OscillatorNode[] = [];
        let worklet: AudioWorkletNode | undefined;
        let params: Map<string, AudioParam> | undefined;
        if (engineWorkletReady(audio)) {
          worklet = new AudioWorkletNode(audio, ENGINE_WORKLET, {
            parameterData: { detune: sound.detune, sub: sound.sub, wave: ENGINE_WAVES[sound.wave] },
          });
          worklet.connect(filter);
          // lib.dom của TS 5.9 chỉ khai báo forEach cho AudioParamMap, còn trình duyệt thì có get().
          params = worklet.parameters as unknown as Map<string, AudioParam>;
        } else {
          // Lần đầu không chờ promise: xe này kêu bằng oscillator, worklet nạp nền cho lần tạo sau.
          void loadEngineWorklet(audio);
          voices.push(
            ...[-sound.detune, sound.detune].map((detune) => {
              const osc = audio.createOscillator();
              osc.type = sound.wave;
              osc.detune.value = detune;
              osc.connect(filter);
              return osc;
            }),
          );
          if (sound.sub > 0) {
            const sub = audio.createOscillator();
            const level = audio.createGain();
            sub.type = "sine";
            level.gain.value = sound.sub;
            sub.connect(level).connect(filter);
            voices.push(sub);
          }
        }
        voices.forEach((osc) => osc.start());
        activeEngine = gain;
        engine = { audio, voices, worklet, params, filter, gain };
      }
      if (Math.abs(ratio - lastRatio) < 0.01 && ratio !== 0 && ratio !== 1) return;
      if (ratio === lastRatio) return;
      lastRatio = ratio;
      const time = audio.currentTime;
      const hz = lerp(sound.hz);
      if (engine.params) {
        engine.params.get("hz")?.setTargetAtTime(hz, time, 0.06);
        engine.params.get("wind")?.setTargetAtTime(ratio, time, 0.08);
      } else {
        engine.voices.forEach((osc, i) =>
          osc.frequency.setTargetAtTime(i < 2 ? hz : hz / 2, time, 0.06),
        );
      }
      engine.filter.frequency.setTargetAtTime(lerp(sound.cutoff) * (cabin ? CABIN_CUTOFF : 1), time, 0.08);
      engine.gain.gain.setTargetAtTime(lerp(sound.gain) * (cabin ? CABIN_GAIN : 1), time, 0.06);
    },
    setCabin(inside: boolean) {
      if (!sound || !engine || cabin === inside) return;
      cabin = inside;
      const time = engine.audio.currentTime;
      engine.filter.frequency.setTargetAtTime(lerp(sound.cutoff) * (inside ? CABIN_CUTOFF : 1), time, CABIN_SMOOTH);
      engine.gain.gain.setTargetAtTime(lerp(sound.gain) * (inside ? CABIN_GAIN : 1), time, CABIN_SMOOTH);
    },
    stop() {
      stopped = true;
      if (!engine) return;
      engine.voices.forEach((osc) => { osc.stop(); osc.disconnect(); });
      engine.worklet?.disconnect();
      engine.filter.disconnect();
      engine.gain.disconnect();
      activeEngine = undefined;
      engine = undefined;
    },
  };
}

/** Tiếng nổ ống xả khi nhả ga (Động cơ cấp 3): tổng hợp tại chỗ, 2 tiếng pụp ngắn, không cần file mp3. */
export function playBackfire() {
  const output = getAudioOutput("sfx");
  if (!output || !getAudioVolumes().sfx || document.hidden) return;
  const { context: audio, gain } = output;
  const length = Math.floor(audio.sampleRate * 0.09);
  const noise = audio.createBuffer(1, length, audio.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.18));
  for (const [delay, volume] of [[0, 0.55], [0.07 + Math.random() * 0.04, 0.35]] as const) {
    const source = audio.createBufferSource();
    source.buffer = noise;
    source.playbackRate.value = 0.8 + Math.random() * 0.3;
    // Lọc thấp cho ra tiếng "pụp" trầm thay vì tiếng xì.
    const filter = audio.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 900;
    const level = audio.createGain();
    level.gain.value = volume;
    source.connect(filter).connect(level).connect(gain);
    source.start(audio.currentTime + delay);
  }
}
