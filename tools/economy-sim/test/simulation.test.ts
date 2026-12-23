import {
  DEFAULT_GAMEPLAY_CONFIG,
  JOBS_CONFIG,
  STARTING_STATE,
  VEHICLES,
} from "@avoria/game-config";
import { careerTable, serviceHour } from "../src/careers";
import { describe, expect, it } from "vitest";

import {
  BICYCLE,
  PD16_BICYCLE_PRICE_XU,
  PROFILES,
  SIM_DAYS,
} from "../src/scenario";
import { renderReport } from "../src/report";
import { renderLivestockLifecycle } from "../src/livestock-lifecycle";
import { simulateShipperEconomy } from "../src/shipper-economy";
import { simulate } from "../src/simulation";

const sum = (values: Record<string, number>) =>
  Object.values(values).reduce((total, amount) => total + amount, 0);

describe("Economy Simulation v3", () => {
  it("giữ lãi Crab không quá 5 lần trồng trọt ở cấp 30, 8 giờ, mưa", () => {
    const { fullFarm, run } = simulateShipperEconomy(30, 8, true);
    expect(fullFarm.xu).toBeGreaterThan(0);
    expect(run.trips).toBeGreaterThan(30);
    expect(run.xu).toBeLessThanOrEqual(5 * fullFarm.xu);
    expect(run.milestoneXp).toBe(350);
  }, 15_000);
  it("dùng cước A+B và tính cả chuồng, bếp vào mốc nông trại", () => {
    const { farm, fullFarm, run, ratio } = simulateShipperEconomy(18, 1, true);
    expect(farm.xu).toBe(900);
    expect(fullFarm.xu).toBeGreaterThan(farm.xu);
    expect(fullFarm.earned["Món nấu"]).toBeGreaterThan(0);
    expect(fullFarm.spent["Cám và thính theo lứa"]).toBeGreaterThan(0);
    expect(fullFarm.minEnergy).toBeGreaterThanOrEqual(0);
    expect(run.xu).toBe(9_583);
    expect(ratio).toBeCloseTo(run.xu / fullFarm.xu);
  });
  it("ghi giờ chơi và ngày lịch tại các mốc ngoài giai đoạn đầu", () => {
    const { milestones } = simulate(PROFILES[1]!, {
      earlyGame: true,
      showroom: false,
      targetLevel: 30,
      maxDays: 90,
    });
    const level10 = milestones.get(10)!;
    const level18 = milestones.get(18)!;
    const level30 = milestones.get(30)!;
    expect(level30.playedMs).toBeGreaterThan(level18.playedMs);
    expect(level18.playedMs).toBeGreaterThan(level10.playedMs);
    expect(level30.elapsedMs).toBeGreaterThan(level30.playedMs);
    expect(level30.activeMs).toBeGreaterThan(level18.activeMs);
    expect(level30.playedMs).toBeGreaterThan(level30.activeMs);
    expect(sum(level30.xp)).toBeGreaterThan(sum(level18.xp));
  });
  it("tính lãi vòng đời và trần mẻ khi quay lại mỗi 8 giờ", () => {
    const report = renderLivestockLifecycle();
    expect(report).toContain(
      "| Gà | 7 | 4 | Sản phẩm + thịt già | 27,5 | 660 | 2,29 | 55 |",
    );
    expect(report).toContain(
      "| Cá Đồng (đề xuất) | 17 | 4 | Bán nguyên | 57,5 | 1.380 | 14,38 | 345 |",
    );
  });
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
    expect(pd16.spent["Xe đạp"]).toBe(PD16_BICYCLE_PRICE_XU);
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

  it.each([false, true])(
    "mua xe theo bậc giá và cấp mở trong kịch bản PD-16 = %s",
    (pd16Bicycle) => {
      const profile = PROFILES[2]!;
      const result = simulate(profile, { pd16Bicycle });
      const reference = simulate(profile, { pd16Bicycle, showroom: false });
      const catalog = Object.entries(VEHICLES)
        .filter(([, vehicle]) => vehicle.priceXu > 0)
        .sort(([, a], [, b]) => a.priceXu - b.priceXu);
      expect(reference.vehicles).toEqual([]);
      expect(reference.spent["Mua xe"]).toBeUndefined();
      expect(result.vehicles.length).toBeGreaterThan(1);
      expect(result.vehicles.map(({ code }) => code)).toEqual(
        catalog.slice(0, result.vehicles.length).map(([code]) => code),
      );
      for (const { code, level, balance, reserve } of result.vehicles) {
        expect(level).toBeGreaterThanOrEqual(VEHICLES[code]!.unlockLevel);
        expect(reserve).toBeGreaterThan(0);
        expect(balance).toBeGreaterThanOrEqual(reserve);
      }
      expect(result.spent["Mua xe"]).toBe(
        result.vehicles.reduce(
          (sum, { code }) => sum + VEHICLES[code]!.priceXu,
          0,
        ),
      );
    },
  );

  // Hai báo cáo chạy tổng cộng 24 lượt mô phỏng, có thể vượt 5 giây trên CI.
  it("xuất timeline, hai kịch bản và kết luận cân bằng", () => {
    const report = renderReport();
    expect(report).toBe(renderReport());
    expect(report).toContain("| Casual |");
    expect(report).toContain("| Normal |");
    expect(report).toContain("| Hardcore |");
    expect(report).toContain("| 30 |");
    expect(report).toContain(`${PD16_BICYCLE_PRICE_XU} Xu`);
    expect(report).toContain("Admin");
    expect(report).toContain("Kết luận");
    expect(report).toContain("Xu dư trước mua xe");
    expect(report).toContain("Xu dư sau mua xe");
  }, 30_000);
});

it("uses shared daily rates even after switching careers", () => {
  expect(
    careerTable().some(
      (row) => row.job === "Shipper" && row.level === 10 && row.xu > 0,
    ),
  ).toBe(true);
  for (const { pay } of JOBS_CONFIG.career.careerRanks) {
    expect(serviceHour(pay)).toEqual({
      xu: pay * 23,
      xp: 1190,
      points: 60,
      cost: 0,
    });
    expect(serviceHour(pay, 5, 60).xu).toBe(pay * 6);
    expect(serviceHour(pay, 0).xu).toBe(0);
  }
}, 30_000);
