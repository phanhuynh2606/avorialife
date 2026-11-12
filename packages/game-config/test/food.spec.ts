import { describe, it, expect } from "vitest";
import { FOOD_CONFIG, planFoodIntake } from "../src/index";

const now = new Date("2026-11-12T03:00:00Z"); // 10:00 giờ VN
const dayStart = new Date("2026-11-11T17:00:00Z");
const base = {
  energy: 50,
  maxEnergy: 100,
  foodEnergyToday: 0,
  foodEnergyResetAt: null,
  digestUntil: null,
};

describe("planFoodIntake (PD-01)", () => {
  it("hồi đủ, cộng bộ đếm ngày và tiêu hóa 30 giây mỗi điểm", () => {
    const r = planFoodIntake(base, 20, now, FOOD_CONFIG);
    expect(r).toMatchObject({
      ok: true,
      recovered: 20,
      foodEnergyToday: 20,
      dayStart,
    });
    if (r.ok) expect(r.digestUntil.getTime() - now.getTime()).toBe(600_000);
  });

  it("chỉ tính phần thực hồi khi gần đầy thanh Thể lực", () => {
    const r = planFoodIntake({ ...base, energy: 95 }, 20, now, FOOD_CONFIG);
    expect(r).toMatchObject({ ok: true, recovered: 5, foodEnergyToday: 5 });
  });

  it("gần chạm trần ngày: chỉ hồi phần còn lại; chạm trần thì từ chối", () => {
    const today = { ...base, foodEnergyResetAt: dayStart };
    expect(
      planFoodIntake({ ...today, foodEnergyToday: 190 }, 20, now, FOOD_CONFIG),
    ).toMatchObject({ ok: true, recovered: 10, foodEnergyToday: 200 });
    expect(
      planFoodIntake({ ...today, foodEnergyToday: 200 }, 20, now, FOOD_CONFIG),
    ).toEqual({ ok: false, reason: "FOOD_CAP_REACHED" });
  });

  it("sang ngày game mới thì bộ đếm về 0", () => {
    const r = planFoodIntake(
      {
        ...base,
        foodEnergyToday: 200,
        foodEnergyResetAt: new Date("2026-11-10T17:00:00Z"),
      },
      20,
      now,
      FOOD_CONFIG,
    );
    expect(r).toMatchObject({ ok: true, foodEnergyToday: 20 });
  });

  it("đang tiêu hóa hoặc Thể lực đầy thì từ chối", () => {
    expect(
      planFoodIntake(
        { ...base, digestUntil: new Date(now.getTime() + 1000) },
        20,
        now,
        FOOD_CONFIG,
      ),
    ).toEqual({ ok: false, reason: "DIGESTING" });
    expect(
      planFoodIntake({ ...base, energy: 100 }, 20, now, FOOD_CONFIG),
    ).toEqual({
      ok: false,
      reason: "ENERGY_FULL",
    });
  });
});
