import { afterEach, expect, it, vi } from "vitest";
import { isGameFrameIdle, startGameFrameLoop } from "../src/hooks/use-game-frame-loop";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function display() {
  let callback: FrameRequestCallback | undefined;
  let id = 0;
  vi.spyOn(performance, "now").mockReturnValue(1000);
  vi.stubGlobal("requestAnimationFrame", (tick: FrameRequestCallback) => {
    callback = tick;
    return ++id;
  });
  vi.stubGlobal("cancelAnimationFrame", (request: number) => {
    if (request === id) callback = undefined;
  });
  return (ms: number) => callback?.(1000 + ms);
}

it.each([30, 60, 90, 120, 144, 240])("keeps real elapsed time on a %i Hz screen", (hz) => {
  const tick = display();
  const advance = vi.fn();
  const stop = startGameFrameLoop(5, advance, 60);
  for (let i = 1; i <= hz * 2; i++) tick(i * 1000 / hz);
  expect(advance).toHaveBeenCalledTimes(Math.min(hz, 60) * 2);
  expect(advance.mock.lastCall?.[0]).toBeCloseTo(7);
  stop();
  tick(2050);
  expect(advance).toHaveBeenCalledTimes(Math.min(hz, 60) * 2);
});

it.each([30, 60, 90, 120, 144, 165, 240] as const)("applies the selected %i FPS limit", (fps) => {
  const tick = display();
  const advance = vi.fn();
  const stop = startGameFrameLoop(0, advance, fps);
  for (let i = 1; i <= 480; i++) tick(i * 1000 / 240);
  expect(advance).toHaveBeenCalledTimes(fps * 2);
  stop();
});

it.each([60, 120, 144, 240])("uses every refresh at %i Hz when uncapped", (hz) => {
  const tick = display();
  const advance = vi.fn();
  const stop = startGameFrameLoop(5, advance, 0);
  for (let i = 1; i <= hz; i++) tick(i * 1000 / hz);
  expect(advance).toHaveBeenCalledTimes(hz);
  expect(advance.mock.lastCall?.[0]).toBeCloseTo(6);
  stop();
});

it("skips missed renders after a stall and resumes without counting paused time", () => {
  const tick = display();
  const advance = vi.fn();
  const stop = startGameFrameLoop(0, advance, 60);
  tick(17);
  tick(500);
  tick(504);
  expect(advance.mock.calls).toEqual([[0.017], [0.5]]);
  stop();
  vi.mocked(performance.now).mockReturnValue(9000);
  const resume = startGameFrameLoop(0.5, advance, 60);
  tick(8017);
  expect(advance.mock.lastCall?.[0]).toBeCloseTo(0.517);
  resume();
});

it("renders at 15 FPS while idle and resumes the selected limit on the next refresh", () => {
  const tick = display();
  const advance = vi.fn();
  let idle = true;
  const stop = startGameFrameLoop(0, advance, 30, () => idle);
  for (let frame = 1; frame <= 59; frame++) tick((frame * 1000) / 60);
  expect(advance).toHaveBeenCalledTimes(14);

  idle = false;
  for (let frame = 60; frame < 120; frame++) tick((frame * 1000) / 60);
  expect(advance).toHaveBeenCalledTimes(44);
  expect(advance.mock.calls[14]?.[0]).toBeCloseTo(1);
  stop();
});

it("keeps the active frame limit while a movement key is held without repeats or movement", () => {
  const tick = display();
  const advance = vi.fn();
  const held = new Set(["KeyW"]);
  let lastActivity = 1000;
  const stop = startGameFrameLoop(0, advance, 60, (now) =>
    isGameFrameIdle(now, lastActivity, held),
  );

  for (let frame = 1; frame <= 240; frame++) tick((frame * 1000) / 60);
  expect(advance).toHaveBeenCalledTimes(240);

  held.clear();
  lastActivity = 5000;
  for (let frame = 241; frame < 360; frame++) tick((frame * 1000) / 60);
  expect(advance).toHaveBeenCalledTimes(359);
  for (let frame = 360; frame < 420; frame++) tick((frame * 1000) / 60);
  expect(advance).toHaveBeenCalledTimes(374);
  stop();
});
