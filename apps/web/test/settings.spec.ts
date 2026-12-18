import { createGameBridge } from "@avoria/game-client/bridge";
import { afterEach, expect, it, vi } from "vitest";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  playbackSettings,
  shouldConfirmBigSpend,
} from "../src/lib/settings";

afterEach(() => vi.unstubAllGlobals());

it("replays the last filter and availability when the scene or HUD remounts", () => {
  const bridge = createGameBridge();
  bridge.send({ type: "setColorPreset", preset: "sunny" });
  bridge.send({ type: "setColorPreset", preset: "film" });
  bridge.emit({ type: "colorGrading", available: true });
  const scene = vi.fn();
  const hud = vi.fn();
  bridge.onCommand((cmd) => scene(cmd));
  bridge.onEvent((event) => hud(event));
  expect(scene).toHaveBeenCalledExactlyOnceWith({ type: "setColorPreset", preset: "film" });
  expect(hud).toHaveBeenCalledWith({ type: "colorGrading", available: true });
});

it.each(["default", "sunny", "film", "unknown", null])("loads or repairs color preset %s", (colorPreset) => {
  vi.stubGlobal("localStorage", { getItem: () => JSON.stringify({ colorPreset }) });
  expect(loadSettings().colorPreset).toBe(colorPreset === "sunny" || colorPreset === "film" ? colorPreset : "default");
});

it.each([undefined, false, true, "false"])("loads driving HUD preference %s", (autoCollapseDrivingHud) => {
  vi.stubGlobal("localStorage", { getItem: () => JSON.stringify({ autoCollapseDrivingHud }) });
  expect(loadSettings().autoCollapseDrivingHud).toBe(autoCollapseDrivingHud !== false);
});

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
