import { trackVoice, getAudioOutput, getAudioVolumes, onAudioReady } from "./output";

const FOOTSTEPS = {
  step_dirt: ["step_dirt_1", "step_dirt_2", "step_dirt_3"],
  step_road: ["step_road_1", "step_road_2", "step_road_3"],
  step_wood: ["step_wood_1", "step_wood_2", "step_wood_3"],
} as const;

export type SoundName =
  | keyof typeof FOOTSTEPS
  | "animal_cat"
  | "animal_chicken"
  | "animal_cow"
  | "animal_dog"
  | "animal_duck"
  | "animal_pig"
  | "card_deal"
  | "card_shuffle"
  | "chip_bet"
  | "piece_place"
  | "cook_boil"
  | "cook_done"
  | "cook_fry"
  | "door_close"
  | "door_open"
  | "door_shop"
  | "event_firework"
  | "temple_bell"
  | "farm_butcher"
  | "farm_dig"
  | "farm_egg"
  | "farm_feed"
  | "farm_fertilize"
  | "farm_milk"
  | "farm_pick"
  | "farm_ripe"
  | "farm_weed"
  | "fish_bite"
  | "fish_cast"
  | "fish_catch"
  | "fish_reel"
  | "game_lose"
  | "game_win"
  | "ship_done"
  | "ship_new_order"
  | "ship_timeout"
  | "social_heart"
  | "ui_click"
  | "ui_close"
  | "ui_error"
  | "ui_levelup"
  | "ui_notify"
  | "ui_open"
  | "ui_quest_done"
  | "ui_reward"
  | "ui_tab"
  | "ui_toggle"
  | "veh_bell"
  | "veh_blinker"
  | "veh_brake"
  | "veh_charge"
  | "veh_fuel"
  | "veh_start";

const SPAM_WINDOW_MS = 150;
const MAX_STARTS = 3;
const PITCH_VARIATION = 0.04;
const buffers = new Map<string, Promise<AudioBuffer | undefined>>();
const soundStarts = new Map<SoundName, number[]>();
const preloadQueue = new Set<SoundName>();

export function fetchAudioBuffer(context: AudioContext, url: string) {
  return fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error(`Audio HTTP ${response.status}`);
      return response.arrayBuffer();
    })
    .then((bytes) => context.decodeAudioData(bytes));
}

export function loadAudioBuffer(context: AudioContext, url: string) {
  const cached = buffers.get(url);
  if (cached) return cached;
  const loading = fetchAudioBuffer(context, url).catch(() => {
    buffers.delete(url);
    return undefined;
  });
  buffers.set(url, loading);
  return loading;
}

function isFootstep(name: SoundName): name is keyof typeof FOOTSTEPS {
  return Object.hasOwn(FOOTSTEPS, name);
}

export function getSoundSample(name: SoundName, random: number) {
  if (!isFootstep(name)) return name;
  const variants = FOOTSTEPS[name];
  return variants[Math.floor(random * variants.length)] ?? variants[0];
}

export function allowSoundStart(starts: number[], now: number) {
  while (starts[0] !== undefined && now - starts[0] >= SPAM_WINDOW_MS) {
    starts.shift();
  }
  if (starts.length >= MAX_STARTS) return false;
  starts.push(now);
  return true;
}

function soundUrl(sample: string) {
  return `/mp3/sfx/${sample}.mp3`;
}

export function playSound(
  name: SoundName,
  opts?: { volume?: number; rate?: number; bus?: "voice" },
): void {
  const volume = opts?.volume ?? 1;
  const bus = opts?.bus ?? (name === "ui_notify" ? "chat" : "sfx");
  const rate = opts?.rate ?? 1 + (Math.random() * 2 - 1) * PITCH_VARIATION;
  if (
    !getAudioVolumes()[bus] ||
    !Number.isFinite(volume) ||
    volume <= 0 ||
    !Number.isFinite(rate) ||
    rate <= 0
  )
    return;
  const output = getAudioOutput(bus);
  if (!output) return;

  const { context, gain } = output;
  const sample = getSoundSample(name, Math.random());
  void loadAudioBuffer(context, soundUrl(sample))
    .then((buffer) => {
      if (
        !buffer ||
        !getAudioVolumes()[bus] ||
        document.hidden ||
        context.state !== "running"
      )
        return;
      const starts = soundStarts.get(name) ?? [];
      if (!allowSoundStart(starts, performance.now())) return;
      soundStarts.set(name, starts);

      const source = context.createBufferSource();
      const envelope = context.createGain();
      source.buffer = buffer;
      source.playbackRate.value = rate;
      envelope.gain.value = volume;
      source.connect(envelope).connect(gain);
      source.onended = () => {
        source.disconnect();
        envelope.disconnect();
      };
      source.start();
      trackVoice(source, gain);
    })
    .catch(() => undefined);
}

function flushPreloads() {
  if (!preloadQueue.size) return;
  const output = getAudioOutput("sfx");
  if (!output) return;
  for (const name of preloadQueue) {
    for (const sample of isFootstep(name) ? FOOTSTEPS[name] : [name]) {
      void loadAudioBuffer(output.context, soundUrl(sample));
    }
  }
  preloadQueue.clear();
}

export function preloadSounds(names: SoundName[]): void {
  for (const name of names) preloadQueue.add(name);
  flushPreloads();
}

onAudioReady(flushPreloads);
