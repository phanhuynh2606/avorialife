import { describe, expect, it } from "vitest";
import { getSoundSample, allowSoundStart } from "../src/audio/samples";
import { getAmbienceLoop } from "../src/audio/background";
import {
  AMBIENCE,
  MUSIC_MOOD,
  lakeAudioMix,
  selectBackgroundAudio,
} from "../../game-config/src/audio";

describe("file audio", () => {
  it("selects all three variants for each footstep group", () => {
    for (const name of ["step_dirt", "step_road", "step_wood"] as const) {
      expect(
        [0, 0.5, 0.999].map((random) => getSoundSample(name, random)),
      ).toEqual([`${name}_1`, `${name}_2`, `${name}_3`]);
    }
    expect(getSoundSample("ui_click", 0.5)).toBe("ui_click");
  });

  it("allows three starts in a rolling window and reopens exactly at 150 ms", () => {
    const starts: number[] = [];
    expect(
      [0, 25, 75, 149, 150, 151, 175].map((time) =>
        allowSoundStart(starts, time),
      ),
    ).toEqual([true, true, true, false, true, false, true]);
  });

  it("trims silence on both ends using the outermost audible samples across channels", () => {
    const channels = [
      Float32Array.of(0, 0.00001, 0.1, 0, 0, 0),
      Float32Array.of(0, 0, 0, -0.2, 0.1, 0),
    ];
    const buffer = {
      numberOfChannels: channels.length,
      length: 6,
      sampleRate: 10,
      getChannelData: (channel: number) => channels[channel]!,
    };
    expect(getAmbienceLoop(buffer)).toEqual({ loopStart: 0.2, loopEnd: 0.5 });
    expect(
      getAmbienceLoop({ ...buffer, getChannelData: () => new Float32Array(6) }),
    ).toEqual({ loopStart: 0, loopEnd: 0.6 });
  });
});

describe("world background audio", () => {
  it("changes the farm music and ambience at 05:00, 11:00 and 18:00", () => {
    expect(
      [4.99, 5, 10.99, 11, 17.99, 18].map((hour) =>
        selectBackgroundAudio(hour, false, "farm"),
      ),
    ).toEqual([
      { mood: MUSIC_MOOD.NIGHT, ambience: [AMBIENCE.FARM_NIGHT] },
      { mood: MUSIC_MOOD.MORNING, ambience: [AMBIENCE.FARM_DAY] },
      { mood: MUSIC_MOOD.MORNING, ambience: [AMBIENCE.FARM_DAY] },
      { mood: MUSIC_MOOD.AFTERNOON, ambience: [AMBIENCE.FARM_DAY] },
      { mood: MUSIC_MOOD.AFTERNOON, ambience: [AMBIENCE.FARM_DAY] },
      { mood: MUSIC_MOOD.NIGHT, ambience: [AMBIENCE.FARM_NIGHT] },
    ]);
  });

  it("fades from the east shore to the street without a step at the radius", () => {
    const mix = (x: number) => lakeAudioMix({ x, y: 87 });
    expect(mix(240)).toBeGreaterThan(mix(258));
    expect(mix(258)).toBeGreaterThan(mix(270));
    expect(mix(270)).toBeGreaterThan(0);
    expect(mix(300)).toBe(0);
  });

  it("layers lake and rain ambience over city ambience", () => {
    for (const point of [
      { x: 51, y: -33 },
      { x: 264, y: -35 },
    ]) {
      expect(selectBackgroundAudio(21, true, "city", point)).toEqual({
        mood: MUSIC_MOOD.RAIN,
        lakeMix: expect.any(Number),
        ambience: [AMBIENCE.CITY, AMBIENCE.LAKE, AMBIENCE.RAIN],
      });
    }
    expect(
      selectBackgroundAudio(11, false, "city", {
        x: 430,
        y: 250,
      }).ambience,
    ).toEqual([AMBIENCE.CITY]);
    expect(selectBackgroundAudio(11, true, "interior")).toEqual({
      mood: MUSIC_MOOD.RAIN,
      ambience: [AMBIENCE.RAIN],
    });
    expect(selectBackgroundAudio(11, true, null)).toEqual({
      mood: null,
      ambience: [],
    });
  });
});
