import {
  AUDIO_CONFIG,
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
let musicPlaying: { mood: NonNullable<MusicMood>; loop: Loop } | undefined;
let musicLoading: { mood: NonNullable<MusicMood> } | undefined;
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

function fadeOut(loop: Loop, onEnded?: () => void) {
  const { source, envelope, startedAt, volume, fade } = loop;
  const now = source.context.currentTime;
  const currentVolume = volume * Math.min(1, (now - startedAt) / fade);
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
  if (!musicMood) {
    if (musicPlaying) fadeOut(musicPlaying.loop);
    musicPlaying = undefined;
    return;
  }
  if (musicPlaying?.mood === musicMood || musicLoading?.mood === musicMood)
    return;
  const output = getAudioOutput("music");
  if (!output || output.context.state !== "running") return;

  const request = { mood: musicMood };
  musicLoading = request;
  void fetchAudioBuffer(output.context, `/mp3/bgm/bgm_${request.mood}.mp3`)
    .then((buffer) => {
      if (musicLoading !== request) return;
      const loop = startLoop(
        output,
        buffer,
        AUDIO_CONFIG.musicGain,
        MUSIC_FADE_SECONDS,
        false,
      );
      if (musicPlaying) fadeOut(musicPlaying.loop);
      musicPlaying = { mood: request.mood, loop };
    })
    .catch(() => undefined)
    .finally(() => {
      if (musicLoading === request) musicLoading = undefined;
    });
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
            buffer,
            AUDIO_CONFIG.ambienceGain,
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

export function setAmbience(keys: AmbienceKey[]): void {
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
