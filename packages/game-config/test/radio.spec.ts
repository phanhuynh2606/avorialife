import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import {
  nextRadioChannel,
  RADIO_CHANNELS,
  RadioChannelSchema,
} from "../src/audio";

it("cycles off through every configured channel and back off", () => {
  const first = nextRadioChannel(null);
  const second = nextRadioChannel(first);
  expect([first, second, nextRadioChannel(second)]).toEqual([
    "sang-ha-noi",
    "pho-dem",
    null,
  ]);
  expect(nextRadioChannel("removed-channel")).toBe(first);
});

it("validates playlists and ships every small licensed file", () => {
  expect(
    RadioChannelSchema.safeParse({
      id: "x",
      name: "X",
      tracks: ["https://example.com/music.mp3"],
    }).success,
  ).toBe(false);
  for (const channel of RADIO_CHANNELS) {
    for (const track of channel.tracks) {
      const file = resolve("apps/web/public", track.slice(1));
      expect(existsSync(file)).toBe(true);
      expect(statSync(file).size).toBeLessThanOrEqual(1_500_000);
    }
  }
});
