const DEFAULT_VOLUMES = { music: 0.6, sfx: 0.8, voice: 1, engine: 1, chat: 1 };
const STORAGE_KEY = "avoria.audio.volumes";
const MASTER_THRESHOLD_DB = -12;
const MASTER_RATIO = 4;
export type AudioBus = keyof typeof DEFAULT_VOLUMES;
const BUS_NAMES: AudioBus[] = ["music", "sfx", "voice", "engine", "chat"];
type Volumes = Readonly<typeof DEFAULT_VOLUMES>;
export type AudioOutput = { context: AudioContext; gain: GainNode };

let context: AudioContext | undefined;
let buses: Record<AudioBus, GainNode> | undefined;
let volumes: Volumes = DEFAULT_VOLUMES;
const listeners = new Set<() => void>();
const readyListeners = new Set<() => void>();

export function onAudioReady(listener: () => void) {
  readyListeners.add(listener);
}

function notifyAudioReady() {
  if (context?.state === "running" && !document.hidden) {
    readyListeners.forEach((listener) => listener());
  }
}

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

let activeVoices = 0;

function updateGain(bus: AudioBus) {
  if (!context || !buses) return;
  const duck = bus === "music" && activeVoices && volumes.voice > 0;
  buses[bus].gain.setTargetAtTime(
    volumes[bus] ** 2 * (duck ? 0.5 : 1),
    context.currentTime,
    0.02,
  );
}

export function trackVoice(source: AudioScheduledSourceNode, output: GainNode) {
  if (output !== buses?.voice) return;
  if (++activeVoices === 1) updateGain("music");
  source.addEventListener(
    "ended",
    () => {
      if (--activeVoices === 0) updateGain("music");
    },
    { once: true },
  );
}

export function setAudioVolume(bus: AudioBus, value: number) {
  const next = validVolume(value, volumes[bus]);
  if (next === volumes[bus]) return;
  volumes = { ...volumes, [bus]: next };
  updateGain(bus);
  if (bus === "voice" && activeVoices) updateGain("music");
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(volumes));
  } catch {
    // Chế độ riêng tư vẫn cho chỉnh âm lượng trong phiên hiện tại.
  }
  listeners.forEach((listener) => listener());
}

function syncVisibility() {
  if (!context) return;
  void (document.hidden ? context.suspend() : context.resume())
    .then(notifyAudioReady)
    .catch(() => undefined);
}

function unlock() {
  if (document.hidden) return;
  try {
    if (!context) {
      if (!window.AudioContext) return;
      context = new AudioContext();
      const master = context.createDynamicsCompressor();
      master.threshold.value = MASTER_THRESHOLD_DB;
      master.ratio.value = MASTER_RATIO;
      master.connect(context.destination);
      buses = {
        music: context.createGain(),
        sfx: context.createGain(),
        voice: context.createGain(),
        engine: context.createGain(),
        chat: context.createGain(),
      };
      for (const name of BUS_NAMES) {
        buses[name].gain.value = volumes[name] ** 2;
        buses[name].connect(master);
      }
      document.addEventListener("visibilitychange", syncVisibility);
      queueMicrotask(notifyAudioReady);
    }
    if (context.state === "running") return;
    void context
      .resume()
      .then(() => {
        if (document.hidden) syncVisibility();
        else notifyAudioReady();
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
      engine: validVolume(saved.engine, validVolume(saved.sfx, DEFAULT_VOLUMES.engine)),
      chat: validVolume(saved.chat, validVolume(saved.sfx, DEFAULT_VOLUMES.chat)),
    };
  } catch {
    // Dữ liệu hỏng hoặc storage bị chặn thì dùng âm lượng mặc định.
  }
  // Ghi nhận cả thao tác xảy ra trước khi callback API hoặc lượt chơi chạy xong.
  window.addEventListener(
    "pointerdown",
    (event) => {
      if (!event.isTrusted || event.pointerType !== "mouse") return;
      // Let the first canvas click paint before opening the mixer and preloading sounds.
      // A sound requested by the click itself still unlocks via getAudioOutput.
      if (!context && event.target instanceof HTMLCanvasElement && navigator.userActivation?.isActive) {
        requestAnimationFrame(() => setTimeout(unlock, 0));
      } else {
        unlock();
      }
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
