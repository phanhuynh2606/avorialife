import {
  AMBIENCE,
  AUDIO_CONFIG,
  RADIO_CHANNELS,
  type AmbienceKey,
  type MusicMood,
} from "@avoria/game-config";
import { getAudioOutput, onAudioReady, type AudioOutput } from "./output";
import { fetchAudioBuffer, loadAudioBuffer } from "./samples";

export type { AmbienceKey, MusicMood };

const MUSIC_FADE_SECONDS = 2;
const AMBIENCE_FADE_SECONDS = 1;
const SILENCE_THRESHOLD = 1e-4;

type Loop = {
  source: AudioBufferSourceNode;
  envelope: GainNode;
  startedAt: number;
  volume: number;
  fade: number;
};

let musicMood: MusicMood = null;
let musicPlaying: { url: string; loop: Loop } | undefined;
let musicLoading: { url: string } | undefined;
interface RadioState {
  available: boolean;
  channel: string | null;
  error: string | null;
}
let radioState: RadioState = { available: false, channel: null, error: null };
let radioTrack = 0;
let radioTransition = false;
const radioListeners = new Set<() => void>();
export const getRadioState = () => radioState;
export function subscribeRadio(listener: () => void) {
  radioListeners.add(listener);
  return () => {
    radioListeners.delete(listener);
  };
}
function updateRadio(patch: Partial<typeof radioState>) {
  radioState = { ...radioState, ...patch };
  radioListeners.forEach((listener) => listener());
}
export function setRadioAvailable(available: boolean) {
  if (radioState.available === available) return;
  updateRadio({ available });
  if (!available) setRadioChannel(null);
}
export function setRadioChannel(channel: string | null) {
  if (
    channel &&
    (!radioState.available ||
      !RADIO_CHANNELS.some((item) => item.id === channel))
  )
    return;
  if (radioState.channel === channel) return;
  radioTrack = 0;
  radioTransition = true;
  musicLoading = undefined;
  // Xuống xe phải im ngay cả khi nhạc nền chưa tải xong.
  if (!channel && musicPlaying?.url.startsWith("/mp3/radio/")) {
    fadeOut(musicPlaying.loop, undefined, AUDIO_CONFIG.radioFadeSeconds);
    musicPlaying = undefined;
  }
  updateRadio({ channel, error: null });
  syncMusic();
}
let ambienceKeys = new Set<AmbienceKey>();
const ambienceLayers = new Map<
  AmbienceKey,
  { loop?: Loop; stopping?: boolean }
>();

export function getAmbienceLoop(
  buffer: Pick<
    AudioBuffer,
    "numberOfChannels" | "length" | "sampleRate" | "getChannelData"
  >,
) {
  let first = buffer.length;
  let last = -1;
  for (let index = 0; index < buffer.numberOfChannels; index += 1) {
    const samples = buffer.getChannelData(index);
    let start = 0;
    let end = samples.length - 1;
    while (
      start < samples.length &&
      Math.abs(samples[start]!) < SILENCE_THRESHOLD
    )
      start += 1;
    if (start === samples.length) continue;
    while (end > start && Math.abs(samples[end]!) < SILENCE_THRESHOLD) end -= 1;
    first = Math.min(first, start);
    last = Math.max(last, end);
  }
  return last < 0
    ? { loopStart: 0, loopEnd: buffer.length / buffer.sampleRate }
    : {
        loopStart: first / buffer.sampleRate,
        loopEnd: (last + 1) / buffer.sampleRate,
      };
}

function startLoop(
  output: AudioOutput,
  buffer: AudioBuffer,
  volume: number,
  fade: number,
  trim: boolean,
) {
  const { context, gain } = output;
  const source = context.createBufferSource();
  const envelope = context.createGain();
  const loop = {
    source,
    envelope,
    startedAt: context.currentTime,
    volume,
    fade,
  };
  source.buffer = buffer;
  source.loop = true;
  if (trim) {
    const { loopStart, loopEnd } = getAmbienceLoop(buffer);
    source.loopStart = loopStart;
    source.loopEnd = loopEnd;
  }
  envelope.gain.setValueAtTime(0, loop.startedAt);
  envelope.gain.linearRampToValueAtTime(volume, loop.startedAt + fade);
  source.connect(envelope).connect(gain);
  source.start(loop.startedAt, source.loopStart);
  return loop;
}

function fadeOut(loop: Loop, onEnded?: () => void, fade = loop.fade) {
  const { source, envelope } = loop;
  const now = source.context.currentTime;
  const currentVolume = envelope.gain.value;
  envelope.gain.cancelScheduledValues(now);
  envelope.gain.setValueAtTime(currentVolume, now);
  envelope.gain.linearRampToValueAtTime(0, now + fade);
  source.onended = () => {
    source.disconnect();
    envelope.disconnect();
    onEnded?.();
  };
  source.stop(now + fade);
}

function syncMusic() {
  const channel = RADIO_CHANNELS.find((item) => item.id === radioState.channel);
  const url =
    channel?.tracks[radioTrack] ??
    (musicMood ? `/mp3/bgm/bgm_${musicMood}.mp3` : null);
  if (!url) {
    radioTransition = false;
    musicLoading = undefined;
    if (musicPlaying) fadeOut(musicPlaying.loop);
    musicPlaying = undefined;
    return;
  }
  if (musicPlaying?.url === url) {
    radioTransition = false;
    return;
  }
  if (musicLoading?.url === url) return;
  const output = getAudioOutput("music");
  if (!output || output.context.state !== "running") return;

  const request = { url };
  musicLoading = request;
  // Nhạc dài không giữ buffer đã giải mã trong cache để tránh tăng RAM trên mobile.
  void fetchAudioBuffer(output.context, url)
    .then((buffer) => {
      if (musicLoading !== request) return;
      const fade =
        channel || radioTransition
          ? AUDIO_CONFIG.radioFadeSeconds
          : MUSIC_FADE_SECONDS;
      const loop = startLoop(
        output,
        buffer,
        AUDIO_CONFIG.musicGain,
        fade,
        false,
      );
      if (musicPlaying) fadeOut(musicPlaying.loop, undefined, fade);
      musicPlaying = { url: request.url, loop };
      radioTransition = false;
      if (channel) {
        loop.source.loop = false;
        loop.source.onended = () => {
          loop.source.disconnect();
          loop.envelope.disconnect();
          if (musicPlaying?.loop !== loop) return;
          musicPlaying = undefined;
          radioTrack = (radioTrack + 1) % channel.tracks.length;
          syncMusic();
        };
      }
    })
    .catch(() => {
      if (musicLoading !== request || !channel) return;
      setRadioChannel(null);
      updateRadio({ error: "Không tải được radio. Bạn thử bật lại nhé." });
    })
    .finally(() => {
      if (musicLoading === request) musicLoading = undefined;
    });
}

const CABIN_RAIN_GAIN = 0.42;
const OPEN_RAIN_GAIN = 0.82;
let rainGain = 1;

let lakeMix = 0;

function ambienceVolume(key: AmbienceKey) {
  let gain = 1;
  if (key === AMBIENCE.RAIN) gain = rainGain;
  if (key === AMBIENCE.LAKE) gain = lakeMix;
  if (key === AMBIENCE.CITY) gain = 1 - lakeMix;
  return AUDIO_CONFIG.ambienceGain * gain;
}

function rampAmbience(key: AmbienceKey) {
  const layer = ambienceLayers.get(key);
  if (!layer?.loop || layer.stopping) return;
  const loop = layer.loop;
  const now = loop.source.context.currentTime;
  loop.volume = ambienceVolume(key);
  const current = loop.envelope.gain.value;
  loop.envelope.gain.cancelScheduledValues(now);
  loop.envelope.gain.setValueAtTime(current, now);
  loop.envelope.gain.linearRampToValueAtTime(loop.volume, now + 0.3);
}

export function setCabinRainGain(inside: boolean, open = false) {
  const gain = inside ? (open ? OPEN_RAIN_GAIN : CABIN_RAIN_GAIN) : 1;
  if (gain === rainGain) return;
  rainGain = gain;
  rampAmbience(AMBIENCE.RAIN);
}

// Mix once per decoded lake recording, without modifying the shared sample.
const birds = new WeakMap<AudioBuffer, AudioBuffer>();
function lakeWithBirds(context: AudioContext, water: AudioBuffer) {
  const cached = birds.get(water);
  if (cached) return cached;
  const { numberOfChannels, length, sampleRate } = water;
  const mix = context.createBuffer(numberOfChannels, length, sampleRate);
  for (let channel = 0; channel < numberOfChannels; channel++) {
    const samples = mix.getChannelData(channel);
    samples.set(water.getChannelData(channel));
    for (const [start, pitch] of [[1, 2200], [1.21, 2700], [6.4, 1950]] as const) {
      const offset = Math.round(start * sampleRate);
      for (let i = 0; i < 0.15 * sampleRate && offset + i < length; i++) {
        const t = i / sampleRate;
        const envelope = Math.sin(Math.PI * t / 0.15) ** 2;
        samples[offset + i] = samples[offset + i]! + 0.06 * envelope *
          Math.sin(2 * Math.PI * t * (pitch + 2400 * t) + 2 * Math.sin(80 * t));
      }
    }
  }
  birds.set(water, mix);
  return mix;
}

function syncAmbience() {
  const output = getAudioOutput("sfx");
  if (!output || output.context.state !== "running") return;

  for (const key of ambienceKeys) {
    if (ambienceLayers.has(key)) continue;
    const layer: { loop?: Loop; stopping?: boolean } = {};
    ambienceLayers.set(key, layer);
    void loadAudioBuffer(output.context, `/mp3/amb/amb_${key}.mp3`)
      .then((buffer) => {
        if (ambienceLayers.get(key) !== layer) return;
        if (buffer)
          layer.loop = startLoop(
            output,
            key === AMBIENCE.LAKE ? lakeWithBirds(output.context, buffer) : buffer,
            ambienceVolume(key),
            AMBIENCE_FADE_SECONDS,
            true,
          );
        else ambienceLayers.delete(key);
      })
      .catch(() => {
        if (ambienceLayers.get(key) === layer) ambienceLayers.delete(key);
      });
  }
}

export function setMusic(mood: MusicMood): void {
  if (musicMood === mood) return;
  musicMood = mood;
  musicLoading = undefined;
  syncMusic();
}

export function setAmbience(keys: AmbienceKey[], mix = keys.includes(AMBIENCE.LAKE) ? 1 : 0): void {
  if (mix !== lakeMix) {
    lakeMix = mix;
    rampAmbience(AMBIENCE.CITY);
    rampAmbience(AMBIENCE.LAKE);
  }
  const next = new Set(keys);
  if (
    next.size === ambienceKeys.size &&
    keys.every((key) => ambienceKeys.has(key))
  )
    return;
  ambienceKeys = next;

  for (const [key, layer] of ambienceLayers) {
    if (next.has(key) || layer.stopping) continue;
    if (!layer.loop) {
      ambienceLayers.delete(key);
      continue;
    }
    layer.stopping = true;
    fadeOut(layer.loop, () => {
      ambienceLayers.delete(key);
      if (ambienceKeys.has(key)) syncAmbience();
    });
  }
  syncAmbience();
}

onAudioReady(() => {
  syncMusic();
  syncAmbience();
});
