import { afterEach, expect, it, vi } from "vitest";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  playbackSettings,
  shouldConfirmBigSpend,
} from "../src/lib/settings";

afterEach(() => vi.unstubAllGlobals());

it("keeps a configured radio channel and repairs removed or invalid saved channels", () => {
  const storage = { getItem: vi.fn(() => '{"radioChannel":"pho-dem"}') };
  vi.stubGlobal("localStorage", storage);
  expect(loadSettings().radioChannel).toBe("pho-dem");
  storage.getItem.mockReturnValue('{"radioChannel":"removed"}');
  expect(loadSettings().radioChannel).toBeNull();
});

it("migrates old FPS settings and repairs stored quality and FOV", () => {
  const storage = { getItem: vi.fn(() => '{"limitFps":true,"quality":"Cao"}') };
  vi.stubGlobal("localStorage", storage);
  expect(loadSettings()).toMatchObject({
    limitFps: 60,
    quality: "Cao",
    fovDeg: 75,
    envEffects: true,
  });
  storage.getItem.mockReturnValue(
    '{"limitFps":999,"quality":"invalid","fovDeg":120}',
  );
  expect(loadSettings()).toMatchObject({
    limitFps: 0,
    quality: "auto",
    fovDeg: 95,
  });
});

it("overrides playback for battery saver and restores the chosen preferences", () => {
  const settings = { ...DEFAULT_SETTINGS, limitFps: 60 as const };
  expect(playbackSettings({ ...settings, batterySaver: true })).toEqual({
    limitFps: 30,
    envEffects: false,
    reduceMotion: true,
  });
  expect(playbackSettings(settings)).toEqual({
    limitFps: 60,
    envEffects: true,
    reduceMotion: false,
  });
});

it("requires confirmation at each currency threshold", () => {
  expect(shouldConfirmBigSpend(9_999, false)).toBe(false);
  expect(shouldConfirmBigSpend(10_000, false)).toBe(true);
  expect(shouldConfirmBigSpend(99, true)).toBe(false);
  expect(shouldConfirmBigSpend(100, true)).toBe(true);
});
