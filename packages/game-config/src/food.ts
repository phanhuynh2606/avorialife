// =============================================================
// Thể lực từ ăn uống (PD-01, ADR-031): trần chung mọi nguồn ăn mỗi ngày game + thời gian tiêu hóa
// =============================================================
import { getGameDayStart } from "./game-day";

export const FOOD_CONFIG = {
  dailyCap: 200,
  digestSecondsPerPoint: 30,
  /** Nông sản ăn sống được: mã vật phẩm → Thể lực hồi. */
  raw: {
    crop_carrot: 3,
    crop_tomato: 3,
    crop_strawberry: 5,
    crop_apple: 6,
    crop_orange: 7,
    crop_starfruit: 8,
    crop_watermelon: 8,
  } as Record<string, number>,
};

export type FoodConfig = typeof FOOD_CONFIG;
export type FoodRefusal = "DIGESTING" | "FOOD_CAP_REACHED" | "ENERGY_FULL";

export interface FoodState {
  /** Thể lực thực tế lúc ăn (đã cộng phần hồi tự nhiên). */
  energy: number;
  maxEnergy: number;
  foodEnergyToday: number;
  foodEnergyResetAt: Date | null;
  digestUntil: Date | null;
  /** No bụng đã mở và chưa đầy: Thể lực đầy vẫn ăn được để lấy no. */
  hungerRoom?: boolean;
}

/**
 * Quyết định một lần ăn: hồi tối đa phần còn trống của thanh Thể lực và của trần ngày.
 * Bộ đếm trần tính theo Thể lực thực hồi (sau khi cắt ở max), sang ngày game mới thì về 0.
 */
export function planFoodIntake(
  state: FoodState,
  gain: number,
  now: Date,
  food: Pick<FoodConfig, "dailyCap" | "digestSecondsPerPoint">,
):
  | {
      ok: true;
      recovered: number;
      foodEnergyToday: number;
      dayStart: Date;
      digestUntil: Date;
    }
  | { ok: false; reason: FoodRefusal } {
  if (state.digestUntil && state.digestUntil > now)
    return { ok: false, reason: "DIGESTING" };
  if (state.energy >= state.maxEnergy && !state.hungerRoom)
    return { ok: false, reason: "ENERGY_FULL" };

  const dayStart = getGameDayStart(now);
  const eatenToday =
    state.foodEnergyResetAt?.getTime() === dayStart.getTime()
      ? state.foodEnergyToday
      : 0;
  const capLeft = food.dailyCap - eatenToday;
  if (capLeft <= 0) return { ok: false, reason: "FOOD_CAP_REACHED" };

  const recovered = Math.min(gain, state.maxEnergy - state.energy, capLeft);
  // ăn chỉ để no (Thể lực đầy) vẫn phải tiêu hoá, không ăn dồn liên tục được
  const digestPoints = Math.max(recovered, state.hungerRoom ? Math.min(gain, capLeft) : 0);
  return {
    ok: true,
    recovered,
    foodEnergyToday: eatenToday + recovered,
    dayStart,
    digestUntil: new Date(
      now.getTime() + digestPoints * food.digestSecondsPerPoint * 1000,
    ),
  };
}
