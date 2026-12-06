import { describe, expect, it } from "vitest";
import { getPetGait, SHIBA_PET_SPECIES } from "../src/pets";

describe("nhịp bước thú cưng", () => {
  it.each([SHIBA_PET_SPECIES, "corgi", "tabby_cat", "white_rabbit"] as const)(
    "%s đi bộ và chạy ở tốc độ tương ứng của chủ",
    (species) => {
      expect(getPetGait(species, 0, 1, "run")).toEqual({ gait: "idle", timeScale: 1 });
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
