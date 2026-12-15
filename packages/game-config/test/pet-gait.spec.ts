import { describe, expect, it } from "vitest";
import { getPetGait, PET_SPECIES, SHIBA_PET_SPECIES } from "../src/pets";

it("uses the owner's gait and paces the clip to the pet's actual speed", () => {
  expect(getPetGait("corgi", 1.6, 1, "walk", 1.6, true)).toEqual({
    gait: "run",
    timeScale: 0.5,
  });
  expect(getPetGait("corgi", 2.7, 1, "run", 2.7, false)).toEqual({
    gait: "walk",
    timeScale: 3,
  });
  expect(getPetGait("corgi", 0, 1, "idle", 0, true).gait).toBe("idle");
});

describe("nhịp bước thú cưng", () => {
  // Tốc độ bàn chân đo trên GLB tại scale 1. Giới hạn bám xe giữ như trước.
  it.each([
    [SHIBA_PET_SPECIES, 0.56, 2.45, 6.4],
    ["tabby_cat", 0.37, 1.56, 6],
    ["white_rabbit", 2.73, 2.73, 4.8],
  ] as const)(
    "%s khớp quãng đường clip khi đi, chạy và theo xe",
    (species, walk, run, limit) => {
      for (const scale of PET_SPECIES[species].growthScale) {
        for (const [speed, running] of [
          [1.5, false],
          [2.88, true],
          [14, true],
        ] as const) {
          const actual = Math.min(speed, limit * scale);
          const { gait, timeScale } = getPetGait(
            species,
            actual,
            scale,
            "idle",
            actual,
            running,
          );
          expect(gait).toBe(running ? "run" : "walk");
          expect(timeScale * scale * (running ? run : walk)).toBeCloseTo(
            actual,
          );
        }
        expect(
          getPetGait(species, 14, scale, "run").timeScale * run,
        ).toBeCloseTo(limit);
      }
    },
  );

  it.each([SHIBA_PET_SPECIES, "corgi", "tabby_cat", "white_rabbit"] as const)(
    "%s đi bộ và chạy ở tốc độ tương ứng của chủ",
    (species) => {
      expect(getPetGait(species, 0, 1, "run")).toEqual({
        gait: "idle",
        timeScale: 1,
      });
      expect(getPetGait(species, 1.5, 0.7, "idle").gait).toBe("walk");
      expect(getPetGait(species, 2.88, 1.4, "walk").gait).toBe("run");
    },
  );

  it("thú nhỏ tăng nhịp cho cùng tốc độ và giới hạn nhịp khi chạy theo xe", () => {
    expect(getPetGait("corgi", 3.2, 1, "run").timeScale).toBe(1);
    expect(getPetGait("corgi", 3.2, 0.7, "run").timeScale).toBeCloseTo(1 / 0.7);
    expect(getPetGait("corgi", 14, 1, "run").timeScale).toBe(2);
  });

  it("thỏ dùng cùng nhịp gallop ở vùng chuyển dáng", () => {
    const walking = getPetGait("white_rabbit", 1.9, 1, "walk");
    const running = getPetGait("white_rabbit", 1.9, 1, "run");
    expect(walking.gait).toBe("walk");
    expect(running.gait).toBe("run");
    expect(walking.timeScale).toBe(running.timeScale);
  });
});
