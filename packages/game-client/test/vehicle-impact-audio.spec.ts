import { expect, it, vi } from "vitest";
import { VEHICLE_IMPACT_AUDIO } from "@avoria/assets-manifest";
import { playVehicleImpact } from "../src/hanoi/vehicle-impact-audio";

it("reuses the impact clip without overlapping playback and tolerates blocked audio", async () => {
  const audio = {
    paused: true,
    volume: 1,
    currentTime: 1,
    play: vi.fn(async () => {
      audio.paused = false;
    }),
  };
  const createAudio = vi.fn(function () {
    return audio;
  });
  vi.stubGlobal("Audio", createAudio);
  try {
    playVehicleImpact();
    playVehicleImpact();
    expect(createAudio).toHaveBeenCalledOnce();
    expect(createAudio).toHaveBeenCalledWith(VEHICLE_IMPACT_AUDIO);
    expect(audio.play).toHaveBeenCalledOnce();
    expect(audio.volume).toBeCloseTo(0.24 * 0.8 ** 2);
    expect(audio.currentTime).toBe(0);

    audio.paused = true;
    audio.currentTime = 1;
    audio.play.mockRejectedValueOnce(new Error("Autoplay blocked"));
    playVehicleImpact();
    await Promise.resolve();
    expect(audio.play).toHaveBeenCalledTimes(2);
    expect(audio.currentTime).toBe(0);
  } finally {
    vi.unstubAllGlobals();
  }
});
