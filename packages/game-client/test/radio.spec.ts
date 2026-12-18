import { beforeEach, expect, it, vi } from "vitest";
import { AMBIENCE, AUDIO_CONFIG } from "@avoria/game-config";

const audio = vi.hoisted(() => {
  const sources: Array<{
    loop: boolean;
    onended: (() => void) | null;
    stop: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];
  const ramps: ReturnType<typeof vi.fn>[] = [];
  const context = {
    state: "running",
    currentTime: 10,
    createBuffer: (_channels: number, length: number) => {
      const data = new Float32Array(length);
      return { numberOfChannels: 1, length, sampleRate: 8000, getChannelData: () => data };
    },
    createBufferSource: () => {
      const source = {
        context,
        loop: true,
        onended: null,
        connect: vi.fn((node) => node),
        start: vi.fn(),
        stop: vi.fn(),
        disconnect: vi.fn(),
      };
      sources.push(source);
      return source;
    },
    createGain: () => {
      const ramp = vi.fn();
      ramps.push(ramp);
      return {
        gain: {
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: ramp,
          cancelScheduledValues: vi.fn(),
        },
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
    },
  };
  return {
    sources,
    ramps,
    context,
    load: vi.fn(),
    fetch: vi.fn(),
    ready: vi.fn(),
  };
});
vi.mock("../src/audio/output", () => ({
  getAudioOutput: () => ({ context: audio.context, gain: {} }),
  onAudioReady: audio.ready,
}));
vi.mock("../src/audio/samples", () => ({
  loadAudioBuffer: audio.load,
  fetchAudioBuffer: audio.fetch,
}));

beforeEach(() => {
  vi.resetModules();
  audio.sources.length = 0;
  audio.ramps.length = 0;
  audio.fetch.mockReset().mockResolvedValue({});
  audio.load.mockReset();
});
const flush = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
};

it("giảm riêng tiếng mưa trong cabin, kể cả khi âm thanh tải muộn", async () => {
  const player = await import("../src/audio/background");
  audio.load.mockResolvedValue({
    numberOfChannels: 0,
    length: 10,
    sampleRate: 10,
  });
  player.setAmbience([AMBIENCE.CITY, AMBIENCE.RAIN]);
  player.setCabinRainGain(true);
  await flush();
  const [city, rain] = audio.ramps;
  const outside = AUDIO_CONFIG.ambienceGain;
  expect(city).toHaveBeenCalledWith(outside, 11);
  expect(rain).toHaveBeenCalledWith(outside * 0.42, 11);
  player.setCabinRainGain(true, true);
  expect(rain).toHaveBeenLastCalledWith(outside * 0.82, 10.3);
  player.setCabinRainGain(false);
  expect(rain).toHaveBeenLastCalledWith(outside, 10.3);
  expect(city).toHaveBeenCalledTimes(1);
});

it("crossfades lake and street on the same loops even if the listener moves during loading", async () => {
  const player = await import("../src/audio/background");
  const water = audio.context.createBuffer(1, 16000);
  audio.load.mockResolvedValue(water);
  const keys = [AMBIENCE.CITY, AMBIENCE.LAKE];
  player.setAmbience(keys, 0.1);
  player.setAmbience(keys, 0.25);
  await flush();
  const [city, lake] = audio.ramps;
  const gain = AUDIO_CONFIG.ambienceGain;
  expect(city).toHaveBeenLastCalledWith(gain * 0.75, 11);
  expect(lake).toHaveBeenLastCalledWith(gain * 0.25, 11);
  player.setAmbience(keys, 0.75);
  expect(city).toHaveBeenLastCalledWith(gain * 0.25, 10.3);
  expect(lake).toHaveBeenLastCalledWith(gain * 0.75, 10.3);
  expect(audio.sources).toHaveLength(2);
  expect(water.getChannelData().every(value => value === 0)).toBe(true);
});

it("fetches BGM and radio without retaining decoded music in the sample cache", async () => {
  const player = await import("../src/audio/background");
  player.setMusic("sang");
  await flush();
  expect(audio.fetch).toHaveBeenLastCalledWith(
    audio.context,
    "/mp3/bgm/bgm_sang.mp3",
  );
  player.setRadioAvailable(true);
  player.setRadioChannel("pho-dem");
  await flush();
  expect(audio.fetch).toHaveBeenLastCalledWith(
    audio.context,
    "/mp3/radio/calm-piano.mp3",
  );
  player.setRadioChannel(null);
  await flush();
  expect(audio.fetch).toHaveBeenLastCalledWith(
    audio.context,
    "/mp3/bgm/bgm_sang.mp3",
  );
  expect(audio.load).not.toHaveBeenCalled();
});

it("loads nothing before activation, crossfades on the music bus and plays the next track", async () => {
  const player = await import("../src/audio/background");
  player.setRadioAvailable(true);
  expect(audio.fetch).not.toHaveBeenCalled();
  player.setMusic("sang");
  await flush();
  player.setRadioChannel("pho-dem");
  await flush();
  expect(audio.fetch).toHaveBeenLastCalledWith(
    audio.context,
    "/mp3/radio/calm-piano.mp3",
  );
  expect(audio.sources[0]!.stop).toHaveBeenCalledWith(11);
  expect(audio.ramps[1]).toHaveBeenCalledWith(1, 11);
  expect(audio.sources[1]!.loop).toBe(false);
  audio.sources[1]!.onended!();
  await flush();
  expect(audio.fetch).toHaveBeenLastCalledWith(
    audio.context,
    "/mp3/radio/rainy-day-lofi.mp3",
  );
  audio.sources[2]!.onended!();
  await flush();
  expect(audio.fetch).toHaveBeenLastCalledWith(
    audio.context,
    "/mp3/radio/calm-piano.mp3",
  );
  player.setRadioAvailable(false);
  await flush();
  expect(player.getRadioState().channel).toBeNull();
  expect(audio.fetch).toHaveBeenLastCalledWith(
    audio.context,
    "/mp3/bgm/bgm_sang.mp3",
  );
  player.setRadioAvailable(true);
  expect(player.getRadioState().channel).toBeNull();
});

it("fades radio out immediately while background music is still loading", async () => {
  const player = await import("../src/audio/background");
  player.setMusic("sang");
  await flush();
  player.setRadioAvailable(true);
  player.setRadioChannel("pho-dem");
  await flush();
  audio.fetch.mockReturnValue(new Promise(() => {}));
  player.setRadioChannel(null);
  expect(audio.sources[1]!.stop).toHaveBeenCalledWith(11);
  expect(player.getRadioState().channel).toBeNull();
});

it("ignores a pending track when leaving the vehicle and refuses unavailable or unknown channels", async () => {
  let resolveTrack!: (buffer: object) => void;
  audio.fetch.mockReturnValue(
    new Promise((resolve) => {
      resolveTrack = resolve;
    }),
  );
  const player = await import("../src/audio/background");
  player.setRadioChannel("pho-dem");
  expect(audio.fetch).not.toHaveBeenCalled();
  player.setRadioAvailable(true);
  player.setRadioChannel("unknown");
  expect(audio.fetch).not.toHaveBeenCalled();
  player.setRadioChannel("pho-dem");
  player.setRadioChannel(null);
  resolveTrack({});
  await flush();
  expect(audio.sources).toHaveLength(0);
});

it("returns to background music and reports a failed radio load", async () => {
  const player = await import("../src/audio/background");
  player.setMusic("sang");
  await flush();
  audio.fetch.mockRejectedValue(new Error("Audio HTTP 503"));
  player.setRadioAvailable(true);
  player.setRadioChannel("pho-dem");
  await flush();
  expect(player.getRadioState()).toMatchObject({
    channel: null,
    error: expect.stringContaining("Không tải được"),
  });
  expect(audio.sources).toHaveLength(1);
});
