import {
  DEFAULT_GAMEPLAY_CONFIG,
  JOBS_CONFIG,
  PD16_SIMULATION_CONFIG,
  STARTING_STATE,
} from "@avoria/game-config";
import { describe, expect, it } from "vitest";

import { BICYCLE, PROFILES, SIM_DAYS } from "../src/scenario";
import { renderReport } from "../src/report";
import { simulate } from "../src/simulation";

const sum = (values: Record<string, number>) =>
  Object.values(values).reduce((total, amount) => total + amount, 0);

describe("Economy Simulation v3", () => {
  it("tái lập cùng seed và đổi kết quả khi đổi seed", () => {
    const normal = PROFILES[1]!;
    const first = simulate(normal, { seed: "p1-a" });
    expect(simulate(normal, { seed: "p1-a" })).toEqual(first);
    expect(simulate(normal, { seed: "p1-b" }).days).not.toEqual(first.days);
  });

  it.each(PROFILES)("giữ giới hạn và đối soát ví của $name", (profile) => {
    const result = simulate(profile);
    expect(result.days).toHaveLength(SIM_DAYS);
    for (const day of result.days) {
      expect(day.minEnergy).toBeGreaterThanOrEqual(0);
      expect(day.foodEnergy).toBeLessThanOrEqual(
        DEFAULT_GAMEPLAY_CONFIG.food.dailyCap,
      );
      expect(day.foodEnergy).toBe(
        day.cookedEnergy + day.shopEnergy + day.rawEnergy,
      );
      expect(day.jobsXu).toBeLessThanOrEqual(JOBS_CONFIG.dailyXuCap);
      expect(day.helpXp).toBeLessThanOrEqual(
        DEFAULT_GAMEPLAY_CONFIG.social.helpXp *
          DEFAULT_GAMEPLAY_CONFIG.social.helpsPerDay,
      );
      expect(day.balance).toBeGreaterThanOrEqual(0);
      expect(day.normalOrders).toBeLessThanOrEqual(
        DEFAULT_GAMEPLAY_CONFIG.orders.perDay,
      );
      expect(day.vipOrders).toBeLessThanOrEqual(
        DEFAULT_GAMEPLAY_CONFIG.orders.vip.perDay,
      );
    }
    expect(result.balance).toBe(
      STARTING_STATE.GOLD + sum(result.earned) - sum(result.spent),
    );
  });

  it("tính giá xe theo kịch bản và thực sự chạy các hệ cuối P1", () => {
    const hardcore = PROFILES[2]!;
    const baseline = simulate(hardcore);
    const pd16 = simulate(hardcore, { pd16Bicycle: true });
    expect(baseline.spent["Xe đạp"] ?? 0).toBe(BICYCLE.priceXu);
    expect(pd16.spent["Xe đạp"]).toBe(PD16_SIMULATION_CONFIG.bicyclePriceXu);
    expect(baseline.days.at(-1)?.story).toBe(
      DEFAULT_GAMEPLAY_CONFIG.quest.story.length,
    );
    expect(baseline.days.some((day) => day.vipOrders > 0)).toBe(true);
    expect(
      baseline.days.some((day) => day.cookedEnergy > 0 && day.shopEnergy > 0),
    ).toBe(true);
    expect(baseline.earned["Câu cá"]).toBeGreaterThan(0);
    expect(baseline.xpSources["Làm thêm"]).toBeUndefined();
  });

  it("xuất timeline, hai kịch bản và kết luận cân bằng", () => {
    const report = renderReport();
    expect(report).toBe(renderReport());
    expect(report).toContain("| Casual |");
    expect(report).toContain("| Normal |");
    expect(report).toContain("| Hardcore |");
    expect(report).toContain("| 30 |");
    expect(report).toContain(`${PD16_SIMULATION_CONFIG.bicyclePriceXu} Xu`);
    expect(report).toContain("Admin");
    expect(report).toContain("Kết luận");
  });
});
