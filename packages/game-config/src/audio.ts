import { z } from "zod";
import { GAME_DAY_OFFSET_MS } from "./game-day";
import { hanoiSurfaceAt, isOnHanoiLakeDeck } from "./hanoi-layout";
import { HANOI_MAP } from "./hanoi-map";
import type { Point } from "./hanoi-walk";
import { fromHanoiWorld } from "./hanoi-world";

export const AUDIO_CONFIG = {
  radioFadeSeconds: 1,
  morningHour: 5,
  afternoonHour: 11,
  nightHour: 18,
  lakeRadiusM: 30,
  musicGain: 1,
  ambienceGain: 0.35,
  footstepGain: 0.35,
  brakeMinSpeedMps: 6,
  brakeMinDecelerationMps2: 8,
  brakeCooldownMs: 1000,
  /** Còn bấy nhiêu giây trước hạn đơn Shipper thì kêu báo gấp. */
  shipperWarnSeconds: 10,
} as const;

export const RadioChannelSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  tracks: z
    .array(z.string().regex(/^\/mp3\/radio\/[a-z0-9-]+\.mp3$/))
    .min(2)
    .max(3),
});

export const RADIO_CHANNELS = z
  .array(RadioChannelSchema)
  .min(2)
  .max(3)
  .parse([
    {
      id: "sang-ha-noi",
      name: "Sáng Hà Nội",
      tracks: [
        "/mp3/radio/vietnam-bamboo-flute.mp3",
        "/mp3/radio/acoustic-guitar.mp3",
      ],
    },
    {
      id: "pho-dem",
      name: "Phố Đêm",
      tracks: ["/mp3/radio/calm-piano.mp3", "/mp3/radio/rainy-day-lofi.mp3"],
    },
  ]);

export function nextRadioChannel(current: string | null) {
  return (
    RADIO_CHANNELS[
      RADIO_CHANNELS.findIndex((channel) => channel.id === current) + 1
    ]?.id ?? null
  );
}

// Pha tiếp đất của hai chân đo trên clip walk/run trong anims.glb.
export const FOOTSTEP_PHASES = {
  walk: [0.27, 0.78],
  run: [0.33, 0.84],
} as const;

export function crossedFootstepPhase(
  clip: string,
  previous: number,
  current: number,
) {
  if (clip !== "walk" && clip !== "run") return false;
  return FOOTSTEP_PHASES[clip].some((contact) =>
    current >= previous
      ? previous < contact && contact <= current
      : previous < contact || contact <= current,
  );
}

export function selectFootstepSound(
  mode: "farm" | "city" | "interior",
  position: Point,
) {
  if (mode === "interior") return "step_wood";
  if (mode === "farm") return "step_dirt";
  const point = fromHanoiWorld(position);
  if (isOnHanoiLakeDeck(point)) return "step_wood";
  return hanoiSurfaceAt(point) === "ground" ? "step_dirt" : "step_road";
}

export function shouldPlayVehicleBrake(
  speed: number,
  brakeDeceleration: number,
  sinceLastMs: number,
) {
  return (
    Math.abs(speed) >= AUDIO_CONFIG.brakeMinSpeedMps &&
    brakeDeceleration >= AUDIO_CONFIG.brakeMinDecelerationMps2 &&
    sinceLastMs >= AUDIO_CONFIG.brakeCooldownMs
  );
}

export const MUSIC_MOOD = {
  MORNING: "sang",
  AFTERNOON: "chieu",
  NIGHT: "dem",
  RAIN: "mua",
} as const;
export type MusicMood = (typeof MUSIC_MOOD)[keyof typeof MUSIC_MOOD] | null;

export const AMBIENCE = {
  FARM_DAY: "vuon_ngay",
  FARM_NIGHT: "vuon_dem",
  CITY: "pho",
  RAIN: "mua",
  LAKE: "ho",
} as const;
export type AmbienceKey = (typeof AMBIENCE)[keyof typeof AMBIENCE];

const lakeShore = HANOI_MAP.water[0]?.outline ?? [];

export function lakeAudioMix(point: Point) {
  let nearest = AUDIO_CONFIG.lakeRadiusM ** 2;
  lakeShore.forEach((a, index) => {
    const b = lakeShore[(index + 1) % lakeShore.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    const fraction = lengthSquared
      ? Math.max(
          0,
          Math.min(
            1,
            ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared,
          ),
        )
      : 0;
    nearest = Math.min(nearest,
      (point.x - a.x - fraction * dx) ** 2 + (point.y - a.y - fraction * dy) ** 2,
    );
  });
  const t = 1 - Math.sqrt(nearest) / AUDIO_CONFIG.lakeRadiusM;
  return t * t * (3 - 2 * t);
}

export function getAudioGameHour(now: number) {
  return new Date(now + GAME_DAY_OFFSET_MS).getUTCHours();
}

export function selectBackgroundAudio(
  hour: number,
  raining: boolean,
  place: "farm" | "city" | "interior" | null,
  position?: Point,
): { mood: MusicMood; ambience: AmbienceKey[]; lakeMix?: number } {
  if (!place) return { mood: null, ambience: [] };

  const isDay =
    hour >= AUDIO_CONFIG.morningHour && hour < AUDIO_CONFIG.nightHour;
  let mood: MusicMood = MUSIC_MOOD.NIGHT;
  if (raining) mood = MUSIC_MOOD.RAIN;
  else if (isDay)
    mood =
      hour < AUDIO_CONFIG.afternoonHour
        ? MUSIC_MOOD.MORNING
        : MUSIC_MOOD.AFTERNOON;

  const ambience: AmbienceKey[] = [];
  if (place === "farm")
    ambience.push(isDay ? AMBIENCE.FARM_DAY : AMBIENCE.FARM_NIGHT);
  const lakeMix = place === "city" && position ? lakeAudioMix(position) : 0;
  if (place === "city") {
    ambience.push(AMBIENCE.CITY);
    if (lakeMix > 0) ambience.push(AMBIENCE.LAKE);
  }
  if (raining) ambience.push(AMBIENCE.RAIN);
  return lakeMix ? { mood, ambience, lakeMix } : { mood, ambience };
}
