import { describe, expect, it } from "vitest";

import {
  createResolutionGovernor,
  effectivePixelRatio,
} from "../src/hooks/use-resolution-governor";

describe("effectivePixelRatio", () => {
  it.each([
    [1920, 1080],
    [2560, 1440],
    [3840, 2160],
  ])(
    "caps Trung at 1.1 MP at %ix%i before applying dynamic scale",
    (width, height) => {
      const dpr = effectivePixelRatio(
        width,
        height,
        { mpx: 1.1, dpr: 1.25 },
        1,
      );
      expect(width * height * dpr ** 2).toBeCloseTo(1_100_000);
      expect(
        effectivePixelRatio(width, height, { mpx: 1.1, dpr: 1.25 }, 0.65),
      ).toBeCloseTo(dpr * 0.65);
    },
  );

  it("limits DPR on small and initially empty viewports", () => {
    expect(effectivePixelRatio(640, 360, { mpx: 1.1, dpr: 1.25 }, 1)).toBe(
      1.25,
    );
    expect(effectivePixelRatio(0, 0, { mpx: 1.1, dpr: 1.25 }, 1)).toBe(1.25);
  });
});

function feed(
  governor: ReturnType<typeof createResolutionGovernor>,
  frameMs: number,
  count: number,
) {
  let downgrade = false;
  for (let i = 0; i < count; i++) {
    if (governor.sample(frameMs, true)) downgrade = true;
  }
  return downgrade;
}

describe("resolution governor", () => {
  it("reduces in steps after 5 seconds and clamps to the preset floor", () => {
    const governor = createResolutionGovernor(0.65);
    feed(governor, 40, 124);
    expect(governor.scale).toBe(1);
    feed(governor, 40, 16);
    expect(governor.scale).toBe(0.9);
    feed(governor, 40, 450);
    expect(governor.scale).toBe(0.65);
  });

  it("recovers in steps after 45 seconds and caps at 1", () => {
    const governor = createResolutionGovernor(0.65);
    feed(governor, 40, 140);
    governor.resetSamples();
    feed(governor, 16, 2750);
    expect(governor.scale).toBe(0.9);
    feed(governor, 16, 100);
    expect(governor.scale).toBe(1);
    feed(governor, 16, 3000);
    expect(governor.scale).toBe(1);
  });

  it("requires both 20 seconds and 200 frames at the floor before downgrading", () => {
    const governor = createResolutionGovernor(0.9);
    expect(feed(governor, 120, 50)).toBe(false);
    expect(governor.scale).toBe(0.9);
    expect(feed(governor, 120, 180)).toBe(false);
    expect(feed(governor, 120, 30)).toBe(true);
  });

  it("does not downgrade early even with more than 200 frames at the floor", () => {
    const governor = createResolutionGovernor(0.9);
    feed(governor, 55, 100);
    expect(feed(governor, 55, 340)).toBe(false);
    expect(feed(governor, 55, 40)).toBe(true);
  });

  it("resets the streak when suspended and measures stutters strictly above 100 ms", () => {
    const governor = createResolutionGovernor(0.65);
    feed(governor, 40, 110);
    governor.resetSamples();
    feed(governor, 40, 30);
    expect(governor.scale).toBe(1);

    governor.resetSamples();
    feed(governor, 16, 90);
    feed(governor, 40, 5);
    feed(governor, 100, 2);
    feed(governor, 120, 3);
    expect(governor.metrics()).toEqual({
      p90Ms: 16,
      p95Ms: 40,
      stutterCount: 3,
    });
    feed(governor, 16, 240);
    expect(governor.metrics()).toEqual({
      p90Ms: 16,
      p95Ms: 16,
      stutterCount: 0,
    });
  });

  it("reports frame time without adapting under an intentional low FPS cap", () => {
    const governor = createResolutionGovernor(0.65);
    for (let i = 0; i < 1000; i++)
      expect(governor.sample(60, false)).toBe(false);
    expect(governor.metrics().p95Ms).toBe(60);
    expect(governor.scale).toBe(1);
  });

  it("requires five consecutive mobile samples below 30 FPS and starts a fresh streak", () => {
    const governor = createResolutionGovernor(0.65, true);
    expect(feed(governor, 40, 100)).toBe(false);
    expect(feed(governor, 25, 40)).toBe(false);
    expect(feed(governor, 40, 124)).toBe(false);
    expect(feed(governor, 40, 1)).toBe(true);
    expect(feed(governor, 40, 100)).toBe(false);
  });

  it("excludes idle FPS and isolated long frames from the mobile downgrade streak", () => {
    const governor = createResolutionGovernor(0.65, true);
    expect(feed(governor, 6000, 1)).toBe(false);
    for (let i = 0; i < 100; i++)
      expect(governor.sample(1000 / 15, false)).toBe(false);
    expect(feed(governor, 40, 100)).toBe(false);
    expect(feed(governor, 40, 25)).toBe(true);
  });

  it("keeps the tier at exactly 30 FPS", () => {
    expect(feed(createResolutionGovernor(0.65, true), 1000 / 30, 240)).toBe(
      false,
    );
  });
});
