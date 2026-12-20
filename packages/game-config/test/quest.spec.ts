import { describe, it, expect } from "vitest";
import {
  questItemName,
  CROPS_CONFIG,
  COOKING_CONFIG,
  DAILY_QUEST_POOL,
  DEFAULT_GAMEPLAY_CONFIG,
  LIVESTOCK_CONFIG,
  MINIGAME_QUEST_GUIDE,
  POIS,
  findQuestProblems,
  getDailyBonusXu,
  getDailyQuestXu,
  parseConfigPayload,
  pickDailyQuests,
} from "../src/index";

const quest = DEFAULT_GAMEPLAY_CONFIG.quest;
const groupOf = (code: string) =>
  quest.dailyPool.find((q) => q.code === code)!.group;

describe("Nhiệm vụ ngày v2", () => {
  it("ghi nơi làm cho mọi nhiệm vụ và ghim được các việc cần ra phố", () => {
    const cityEvents = new Set(["eat", "poi_visit", "market_buy", "minigame_play", "fish_catch"]);
    for (const q of DAILY_QUEST_POOL) {
      expect(q.locations.length, q.code).toBeGreaterThan(0);
      for (const location of q.locations) {
        expect(location.label.trim(), q.code).not.toBe("");
        if (q.group === "street" || cityEvents.has(q.event)) {
          expect(location.poi, q.code).toBeDefined();
        }
        if (location.poi) expect(POIS.some((poi) => poi.code === location.poi), q.code).toBe(true);
        if (q.group === "farm" || q.group === "livestock" || q.group === "kitchen") {
          expect(location).toEqual({ label: "vườn nhà" });
        }
      }
    }
  });

  it("giới thiệu mini-game ở đúng cấp mở nhiệm vụ và ghim hai nơi có sảnh chơi", () => {
    const daily = DAILY_QUEST_POOL.find((q) => q.event === "minigame_play");
    expect(daily?.minLevel).toBe(10);
    expect(daily?.minLevel).toBe(MINIGAME_QUEST_GUIDE.level);
    expect(daily?.locations.map((place) => place.poi)).toEqual(["cong_vien", "khu_tro_choi"]);
  });

  it("chọn 4 nhiệm vụ cố định theo người chơi + ngày, có Trồng trọt, chỉ loại đã mở và đang bật", () => {
    for (const level of [1, 3, 8, 15, 30]) {
      const a = pickDailyQuests("p_1", "2026-11-12", quest, level);
      expect(a).toHaveLength(4);
      expect(new Set(a.map((q) => q.code)).size).toBe(4);
      expect(a.some((q) => q.group === "farm")).toBe(true);
      expect(a.every((q) => q.enabled && q.minLevel <= level)).toBe(true);
      expect(pickDailyQuests("p_1", "2026-11-12", quest, level)).toEqual(a);
    }
  });

  it("không trùng nhóm khi đủ nhóm (Lv 15 có farm, economy, street, livestock, kitchen)", () => {
    const a = pickDailyQuests("p_9", "2026-11-13", quest, 15);
    expect(new Set(a.map((q) => groupOf(q.code))).size).toBe(4);
  });

  it("đổi nhiệm vụ: giữ 3 cái còn lại, không chọn lại cái vừa bỏ", () => {
    const day = pickDailyQuests("p_1", "2026-11-12", quest, 15);
    const [old, ...keep] = day;
    const next = pickDailyQuests("p_1", "2026-11-12", quest, 15, keep, [
      old!.code,
    ]);
    expect(next.slice(0, 3)).toEqual(keep);
    expect(next).toHaveLength(4);
    expect(next.map((q) => q.code)).not.toContain(old!.code);
  });

  it("thưởng mỗi nhiệm vụ 30 + 3 × cấp; 4 nhiệm vụ + thưởng tổng = 150 + 15 × cấp", () => {
    expect(getDailyQuestXu(5, quest)).toBe(45);
    expect(4 * getDailyQuestXu(5, quest) + getDailyBonusXu(5, quest)).toBe(225);
  });
});

describe("Cốt truyện & kiểm tra publish", () => {
  it("20 nhiệm vụ, tổng 4.240 Xu + 3.340 XP (28.2)", () => {
    expect(quest.story).toHaveLength(20);
    expect(quest.story.reduce((s, q) => s + q.rewardXu, 0)).toBe(4240);
    expect(quest.story.reduce((s, q) => s + q.rewardXp, 0)).toBe(3340);
  });

  it("tân thủ bước 5 là tut_eat_city", () => {
    expect(quest.tutorial[4]!.code).toBe("tut_eat_city");
  });

  it("config mặc định không có mục tiêu ảo", () => {
    expect(
      findQuestProblems(
        quest,
        CROPS_CONFIG,
        LIVESTOCK_CONFIG,
        COOKING_CONFIG,
        DEFAULT_GAMEPLAY_CONFIG.trees,
      ),
    ).toEqual([]);
  });

  it("từ chối mục tiêu không có thật hoặc mở sau cấp nhận nhiệm vụ", () => {
    const bad = parseConfigPayload("quest", {
      ...quest,
      story: [
        {
          ...quest.story[0]!,
          deliver: [{ itemCode: "crop_khong_co", quantity: 1 }],
        },
        {
          ...quest.story[1]!,
          objectives: [
            { event: "cook", target: 1, filter: "dish_egg_milk_bread" },
          ],
        },
      ],
    });
    const problems = findQuestProblems(
      bad,
      CROPS_CONFIG,
      LIVESTOCK_CONFIG,
      COOKING_CONFIG,
    );
    expect(problems).toHaveLength(2);
    expect(problems[1]).toMatch(/mở ở Lv 18/);
  });

  it("bản config cũ (chưa có story, pool không có minLevel) vẫn parse được", () => {
    const old = parseConfigPayload("quest", {
      tutorial: [
        {
          code: "tut_plant",
          name: "x",
          event: "plant",
          target: 1,
          rewardXu: 20,
        },
      ],
      dailyPool: [
        { code: "daily_harvest", name: "x", event: "harvest", target: 10 },
      ],
      dailyPerDay: 1,
      dailyBonusBaseXu: 50,
      dailyBonusPerLevelXu: 10,
      plotMilestoneXuPerPlot: 10,
    });
    expect(old.story).toHaveLength(20);
    expect(old.dailyPool[0]).toMatchObject({ minLevel: 1, enabled: true });
  });
});

it("hiện tên quả khi giao nhiệm vụ", () => {
  expect(["crop_starfruit", "crop_apple", "crop_orange"].map(questItemName)).toEqual(["Khế", "Táo", "Cam"]);
});
