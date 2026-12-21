import { it, expect } from "vitest";
import { AchievementSchema, ACHIEVEMENT_DEFAULTS, ACHIEVEMENTS } from "../src";
it("giữ mã mốc cố định, tăng dần và giới hạn thưởng", () => {
  const first = ACHIEVEMENTS[0].code;
  const valid = ACHIEVEMENT_DEFAULTS[first];
  expect(AchievementSchema.parse(ACHIEVEMENT_DEFAULTS)).toEqual(
    ACHIEVEMENT_DEFAULTS,
  );
  for (const change of [{ target: 1000 }, { rewardXu: 501 }, { target: 0 }])
    expect(
      AchievementSchema.safeParse({
        ...ACHIEVEMENT_DEFAULTS,
        [first]: { ...valid, ...change },
      }).success,
    ).toBe(false);
  expect(ACHIEVEMENTS.filter((a) => a.title)).toHaveLength(7);
});
